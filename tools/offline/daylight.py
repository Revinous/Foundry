"""Deterministic, scene-linear illumination for the offline film path.

These are art-directable approximations in the film's exposure range. The
atmosphere is not a weather simulation or a calibrated spectral sky.
"""
import math
from xml.etree import ElementTree as ET

import numpy as np

if __name__ == "__main__":
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent))

from imaging import save_linear


def _direction(yaw, pitch):
    y, p = math.radians(yaw), math.radians(pitch)
    return np.array([math.sin(y) * math.cos(p), math.sin(p), math.cos(y) * math.cos(p)])


def _sphere(h):
    # In Mitsuba's equirectangular map +Z is at u=.5, +X at u=.25, zenith v=0.
    step = math.pi / h
    az = math.pi - (np.arange(h * 2) + .5) * step
    el = math.pi / 2 - (np.arange(h)[:, None] + .5) * step
    c = np.cos(el)
    return np.stack([c * np.sin(az), np.broadcast_to(np.sin(el), (h, h*2)),
                     c * np.cos(az)], axis=2), c * (2 * math.sin(step / 2) * step)


def _cirrus(rays, amount):
    # Infinite plane in world space. Azimuth wrap and camera changes cannot
    # create a seam or make the clouds move with the viewer.
    elevation = np.maximum(rays[..., 1], .02)
    u = rays[..., 0] / elevation
    v = rays[..., 2] / elevation
    cells = np.random.default_rng(83).random((256, 256))
    field = np.zeros_like(u)
    for octave in range(6):
        x = (.55*u + .22*v) * (2**octave)
        y = (1.51*v - .32*u) * (2**octave)
        i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        a, b = x-i, y-j
        a, b = a*a*(3-2*a), b*b*(3-2*b)
        low = (1-a)*cells[i%256,j%256] + a*cells[(i+1)%256,j%256]
        high = (1-a)*cells[i%256,(j+1)%256] + a*cells[(i+1)%256,(j+1)%256]
        field += (.55**octave)*((1-b)*low + b*high - .5)
    return (np.clip((field + amount - .53)*2.5, 0, 1) *
            np.clip((elevation-.04)*6, 0, 1))[..., None]


def _banks(rays, amount, sun):
    """Two wind-sheared cloud decks with a finite path near the horizon."""
    h = np.sqrt(np.maximum(0, rays[...,1])**2 + .0225)
    x,z = rays[...,0]/h, rays[...,2]/h
    lut = np.random.default_rng(351).random((128,128))
    def layer(u, v):
        i,j = np.floor(u).astype(int),np.floor(v).astype(int)
        a,b = u-i,v-j
        a,b = a*a*(3-2*a), b*b*(3-2*b)
        lo = (1-a)*lut[i%128,j%128]+a*lut[(i+1)%128,j%128]
        hi = (1-a)*lut[i%128,(j+1)%128]+a*lut[(i+1)%128,(j+1)%128]
        return lo*(1-b)+hi*b-.5
    def density(u,v):
        u = u + .86*layer(u*.7,v*.6)
        v = v + .64*layer(u*.9+1,v*.86)
        n = np.zeros_like(x)
        for scale in (1,2,4,8,16,32):
            n += layer(u*scale,v*scale)*scale**(-.82)
            u,v = .8*u+.6*v,.8*v-.6*u
        return np.clip((n+amount-.41)*1.65,0,1)
    a = density(x,z)
    b = density(x+.12*sun[0],z+.12*sun[2])
    cover = (1-np.exp(-a*2.4))*np.clip(rays[...,1]*12,0,1)
    shade = np.clip(1+.82*(a-b)-.38*a,.36,1.34)
    return cover[...,None],shade[...,None]


def _day(world, rays, solid_angle):
    sun = _direction(world["sunYaw"], world["sunPitch"])
    dust = (world["turbidity"] - 2) / 6
    # Approximate air mass with a finite path toward the horizon. Short
    # wavelengths attenuate faster on long paths through the atmosphere.
    altitude = max(0., sun[1])
    air_mass = 1 / math.sqrt(altitude**2 + .0025)
    extinction = np.array([.046, .104, .213]) + dust * np.array([.11, .13, .16])
    trans = np.exp(-air_mass * extinction)
    direct = world["power"] * 6 * trans
    mu = np.clip(rays @ sun, -1., 1.)
    elevation = rays[..., 1]
    air = np.exp(-np.maximum(elevation, 0) * (8 - 4 * dust))
    base = np.array([.105, .245, .49]) * (.65 + .35 * altitude)
    horizon = np.array([.92, .94, 1.02]) + dust * .21
    blue = (.76 + .24 * mu**2)[..., None] * base
    sky = blue + air[..., None] * (horizon - blue)
    # The broad forward lobe is scattered skylight. The disk below uses a
    # separate budget, so artists may vary the sky without changing the sun.
    glow = .9 + 1.4 * dust
    mie = .012 + dust * .038
    forward = (mie / (1 + mie - mu)) ** 1.38
    dawn = np.exp(-altitude * 4.5) * air * np.maximum(mu, 0)**2
    sky += (glow * forward)[..., None] * (.33 + 1.6 * trans)
    sky += dawn[..., None] * np.array([1.9, .55, -.13])
    if world.get("clouds"):
        cover = _cirrus(rays, world["clouds"]) * .7
        lit = np.array([.30,.34,.42]) + trans * (.8 + 1.4 * forward[..., None])
        mix = world.get("cloudDepth",0)
        if mix:
            banks,shade = _banks(rays,world["clouds"],sun)
            cover = cover*(1-mix)+banks*mix
            lit *= 1+mix*(shade-1)
        sky = sky * (1-cover) + lit * cover
    below = np.exp(np.minimum(elevation, 0) * 24)[..., None]
    ground = np.array([.055, .065, .072])
    sky = world["sky"] * (below * sky + (1 - below) * ground)

    # Keep a sharp direct source for small shadows. Reserve a fraction of
    # the same irradiance for a finite, filterable disk seen in reflections.
    radius = world.get("sunRadius", .25)
    disk = np.exp((mu - 1) / math.radians(radius)**2)
    disk /= (disk * solid_angle * np.maximum(mu, 0)).sum()
    # Broader sources shift the direct budget into the sampled disk so
    # penumbrae soften. Preserve the original split for pre-existing worlds.
    fraction = 1 - .84 * math.exp(-1.7 * max(0., radius - .25))
    return sky + disk[..., None] * (fraction * direct), -sun, (1 - fraction) * direct


def _card(rays, yaw, pitch, width, height):
    # Project a rectangular softbox onto the unit sphere. No physical plane
    # lies between the camera and the subject, even for very close lenses.
    normal = _direction(yaw, pitch)
    right = _direction(yaw + 90, 0)
    up = np.cross(normal, right)
    z = np.maximum(rays @ normal, 1e-6)
    x, y = (rays @ right) / width, (rays @ up) / height
    t = np.maximum(abs(x), abs(y)) / z
    return np.clip((1 - t) * 8, 0., 1.)[..., None]


def _studio(look, rays, backdrop=None):
    yaw, pitch = look["keyYaw"], look["keyPitch"]
    warmth = look["warmth"]
    # Narrow sources should not dim the subject as the box shrinks.
    size = .16 + .51 * look["softness"]
    key = _card(rays, yaw, pitch, size, size * 1.22)
    fill = _card(rays, yaw + 82, 10, .68, .76)
    rim = _card(rays, yaw - 83, 30, .176, .8)
    tint = np.array([1 + .28 * min(warmth, 0), .97 - .08 * abs(warmth),
                     .95 - .39 * warmth])
    base = np.array([.019, .031, .054])
    horizon = np.exp(-((rays[..., 1] + .17) * 3.8)**2)[..., None]
    ambient = np.array([.012, .017, .028]) + base * horizon
    # Reflective cards, fill and backdrop share a real environment. Their
    # light is sampled both for direct illumination and secondary bounces.
    sources = (key * (look["key"] * (.85 / size**2 + .67)) * tint
            + fill * look["fill"] * np.array([.94, 1.12, 1.41])
            + rim * look["rim"] * np.array([4.8, 6.5, 9.]))
    if backdrop:
        # A fixed studio flag masks the bright cards within the solid angle
        # of the entire take, including in reflections. No frame-by-frame relight.
        axis = _direction(backdrop["yaw"], backdrop["pitch"])
        angle = np.arccos(np.clip(rays @ axis, -1., 1.))
        t = np.clip((angle - math.radians(backdrop["radius"])) / .12, 0., 1.)
        sources *= (t*t*(3-2*t))[..., None]
    return ambient * look["reflections"] + sources


def _room(look, rays, focus=0., area=None):
    """A world-fixed lighting approximation. Large mullioned opening plus soft bounce."""
    angle = look["keyYaw"]
    normal = _direction(angle, 12)
    right = _direction(angle + 90, 0)
    up = np.cross(normal, right)
    cos = rays @ normal
    z = np.maximum(cos, .001)
    u, v = (rays @ right)/z, (rays @ up)/z
    def soft(x, width):
        t = np.clip(.5+x/width, 0, 1)
        return t*t*(3-2*t)
    # Use a sky gradient and retain narrow mullions in corneal reflections.
    opening = (cos > 0)*soft(.51-abs(u),.025)*soft(.84-abs(v),.025)
    divider = soft(abs(u+.085)-.018,.015)*soft(abs(v-.19)-.024,.017)
    window = opening*(.08+.92*divider)*(.38+.62*soft(v+.23,.6))
    if focus:
        # Redistribute a fraction of the opening's energy to a smaller pane.
        # This is a world-space emitter for all surfaces and all ray types.
        if not 0 <= focus <= 1 or area is None:
            raise ValueError("Invalid window focus")
        pane = opening*soft(.077-abs(u+.16),.018)*soft(.085-abs(v-.146),.018)
        flux = (pane*area).sum()
        if flux > 0:
            fraction = .67*focus
            window = (1-fraction)*window + fraction*pane*((window*area).sum()/flux)
    daylight = np.array([.87,.96,1.12])*(3.8*look["key"])
    # Cool light from the window falls off toward the opposite wall.
    x,y = rays @ _direction(128,0),rays[...,1]
    plaster = (.12+.53*soft(.23-x,.95))*(.8+.2*soft(y,.42))
    recess = .55+.45*soft(abs(x-.69)-.09,.11)
    sill = 1-.27*soft(-.13-y,.05)
    wall = np.array([.56,.48,.39])*(plaster*recess*sill)[...,None]
    bounced = np.array([.14,.19,.23])*(look["fill"]*soft(cos,.65))[...,None]
    edge = _card(rays, angle-89, 34,.38,.75)*look["rim"]*np.array([1.1,1.04,.91])
    return (wall+bounced)*look["reflections"]+window[...,None]*daylight+edge


def light_scene(scene, info):
    """Emit a single local HDR map plus the remaining direct solar flux."""
    world = info["world"]
    outdoor = "sunYaw" in world
    rays, area = _sphere(512 if outdoor else 256)
    if outdoor:
        data, direction, power = _day(world, rays, area)
        if power.any():
            light = ET.SubElement(scene, "emitter", type="directional")
            ET.SubElement(light, "vector", name="direction", **dict(zip("xyz", map(str, direction))))
            ET.SubElement(light, "rgb", name="irradiance", value=",".join(map(str, power)))
    else:
        data = _studio(info["look"], rays, world.get("backdrop"))
        if world.get("roomLight"):
            mix = world["roomLight"]
            data = data*(1-mix)+_room(info["look"],rays,world.get("windowFocus",0.),area)*mix
    if data.any():
        save_linear("illumination.pfm", data)
        env = ET.SubElement(scene, "emitter", type="envmap")
        ET.SubElement(env, "string", name="filename", value="illumination.pfm")


def _check():
    rays, area = _sphere(256)
    assert np.isclose(area.sum() * rays.shape[1], 4 * math.pi)
    noon = dict(sunYaw=90, sunPitch=65, power=1., sky=1., turbidity=3)
    dusk = dict(noon, sunPitch=7)
    bright, _, high = _day(noon, rays, area)
    warm, direction, low = _day(dusk, rays, area)
    assert np.all(np.isfinite(warm)) and warm.min() > 0 and bright.min() > 0
    assert high[2] / high[0] > low[2] / low[0]
    cloud, _, _ = _day(dict(dusk, clouds=.5), rays, area)
    assert np.isfinite(cloud).all() and np.abs(cloud-warm).max() > .01
    v, u = np.unravel_index(warm[..., 0].argmax(), warm.shape[:2])
    assert abs(u / warm.shape[1] - .25) < .005 and v < warm.shape[0] / 2
    assert rays[v, u] @ -direction > .999
    indirect, _, off = _day(dict(dusk, power=0), rays, area)
    assert not off.any()
    disk = warm - indirect
    incident = np.maximum(rays @ -direction, 0) * area
    assert np.allclose((disk * incident[..., None]).sum(axis=(0, 1)), low * (.16 / .84))
    portrait = dict(keyYaw=-38, keyPitch=30, key=1., fill=.5, rim=1.,
                    warmth=.18, softness=.5, reflections=1.)
    soft = _studio(portrait, rays)
    shielded = _studio(portrait, rays, dict(yaw=portrait["keyYaw"], pitch=portrait["keyPitch"], radius=25))
    direction = _direction(portrait["keyYaw"], portrait["keyPitch"])
    bright = _studio(portrait, rays)
    assert np.allclose(shielded[rays @ direction < 0], bright[rays @ direction < 0])
    assert shielded[rays @ direction > .99].max() < bright[rays @ direction > .99].max() * .2
    hard = _studio(dict(portrait, softness=0), rays)
    assert np.isfinite(soft).all() and soft.min() > 0
    assert hard.max() > soft.max() > 1
    assert np.array_equal(soft, _studio(portrait, rays))
    window = _room(portrait, rays)
    # A brighter patch must track the light direction, never camera or eye
    # position. Hold the integrated RGB energy of the room fixed.
    for yaw in (-51, 39):
        look = dict(portrait, keyYaw=yaw)
        broad = _room(look, rays)
        focused = _room(look, rays, .85, area)
        assert np.allclose(((focused-broad)*area[...,None]).sum(axis=(0,1)), 0, atol=1e-7)
        peak = (focused-broad).sum(axis=2)
        assert peak.max() > 2 and np.isfinite(peak).all()
        assert (rays[np.unravel_index(peak.argmax(), peak.shape)] @ _direction(yaw, 12)) > .91
    assert np.isfinite(window).all() and window.min() > 0
    assert np.array_equal(window, _room(portrait, rays))
    # The window follows the spatial key, and moving the key relocates the principal peak.
    for angle in [-38, 97]:
        probe = _room(dict(portrait, keyYaw=angle, rim=0), rays)
        # Integrate the emitted window, since the brightest texel may sit on its far corner.
        ambient = _room(dict(portrait, keyYaw=angle, rim=0, key=0), rays)
        radiance = (probe[..., 2] - ambient[..., 2]) * area
        axis = _direction(angle, 12)
        assert radiance.sum() > 0 and radiance[rays @ axis <= 0].sum() == 0
        centroid = (rays * radiance[..., None]).sum(axis=(0, 1))
        assert centroid @ axis > .96 * np.linalg.norm(centroid)
    banks, ray, watts = _day(dict(dusk, clouds=.5, cloudDepth=1.), rays, area)
    assert np.isfinite(banks).all() and banks.min() >= 0
    assert np.array_equal(ray, _day(dusk, rays, area)[1]) and np.isfinite(watts).all()
    assert np.abs(banks-cloud).max() > .01
    assert np.array_equal(cloud, _day(dict(dusk, clouds=.5, cloudDepth=0), rays, area)[0])
    print("Checked sky direction, spectral shift, solar energy, cloud banks and studio window placement")


if __name__ == "__main__":
    _check()
