"""Read numeric FLAME 2023 Open arrays locally. No pickle execution or imports from the asset."""
import argparse
import hashlib
import math
import pickletools
import sys
import zipfile
from pathlib import Path
import numpy as np

LIMIT = 256 * 1024 * 1024
NAME = "flame2023_Open.pkl"
SOURCE = "https://flame.is.tue.mpg.de/modellicense.html"


class Record:
    def __init__(self, name, args=()):
        self.name, self.args, self.state = name, args, None


def parse(data):
    # A small data stack. GLOBAL names are inert strings. Never resolve a
    # callable, instantiate an upstream class, or invoke its state hooks.
    stack, marks, memo = [], [], {}
    for index, (opcode, arg, offset) in enumerate(pickletools.genops(data)):
        if index > 100000 or len(marks) > 128:
            raise ValueError("model metadata too large")
        op = opcode.name
        if op in ("PROTO", "FRAME"):
            continue
        if op == "MARK":
            marks.append(len(stack))
        elif op == "GLOBAL":
            stack.append(Record(arg))
        elif op == "STACK_GLOBAL":
            name, module = stack.pop(), stack.pop()
            if type(name) is not str or type(module) is not str:
                raise ValueError("invalid array metadata")
            stack.append(Record(module+" "+name))
        elif op in ("REDUCE", "NEWOBJ"):
            args, ref = stack.pop(), stack.pop()
            if type(ref) is not Record or type(args) is not tuple:
                raise ValueError("unsupported record")
            if ref.name == "_codecs encode" and len(args)==2 and args[1]=="latin1" and type(args[0]) is str:
                stack.append(args[0].encode("latin1"))
            else:
                stack.append(Record(ref.name,args))
        elif op == "BUILD":
            state = stack.pop()
            if type(stack[-1]) is not Record:
                raise ValueError("unknown array state")
            stack[-1].state = state
        elif op in ("MEMOIZE", "BINPUT", "LONG_BINPUT", "PUT"):
            memo[len(memo) if op == "MEMOIZE" else arg] = stack[-1]
        elif op in ("BINGET", "LONG_BINGET", "GET"):
            stack.append(memo[arg])
        elif op in ("BININT","BININT1","BININT2","LONG1","LONG4","INT","FLOAT","BINFLOAT",
                    "BINBYTES","SHORT_BINBYTES","BINBYTES8","BYTEARRAY8","SHORT_BINUNICODE",
                    "BINUNICODE","BINUNICODE8","UNICODE","BINSTRING","SHORT_BINSTRING"):
            stack.append(arg)
        elif op in ("EMPTY_TUPLE","EMPTY_DICT","EMPTY_LIST","NEWTRUE","NEWFALSE","NONE"):
            stack.append({"EMPTY_TUPLE":(),"EMPTY_DICT":{},"EMPTY_LIST":[],"NEWTRUE":True,
                          "NEWFALSE":False,"NONE":None}[op])
        elif op in ("TUPLE1","TUPLE2","TUPLE3"):
            n=int(op[-1])
            stack[-n:]=[tuple(stack[-n:])]
        elif op in ("TUPLE","DICT","LIST","SETITEMS","APPENDS"):
            start=marks.pop()
            values=stack[start:]
            del stack[start:]
            if op=="TUPLE":
                stack.append(tuple(values))
            elif op=="LIST":
                stack.append(values)
            elif op=="APPENDS":
                stack[-1].extend(values)
            else:
                if op=="DICT":
                    stack.append({})
                stack[-1].update(zip(values[::2],values[1::2],strict=True))
        elif op=="SETITEM":
            value,key=stack.pop(),stack.pop()
            stack[-1][key]=value
        elif op=="APPEND":
            value=stack.pop()
            stack[-1].append(value)
        elif op=="STOP" and len(stack)==1 and type(stack[0]) is dict and offset+1==len(data):
            return stack[0]
        else:
            raise ValueError("unsupported model opcode "+op)
    raise ValueError("missing model dictionary")


def numeric(item, shape, kinds):
    if type(item) is not Record:
        raise ValueError("expected a dense array")
    if item.name in ("numpy.core.multiarray _reconstruct","numpy._core.multiarray _reconstruct"):
        version,dims,dtype,fortran,raw=item.state
        order="F" if fortran else "C"
    elif item.name in ("numpy.core.numeric _frombuffer","numpy._core.numeric _frombuffer"):
        raw,dtype,dims,order=item.args
    else:
        raise ValueError("unsupported array encoding")
    if dims!=shape or order not in ("C","F") or dtype.name!="numpy dtype" or dtype.args[0] not in kinds:
        raise ValueError("unexpected array layout")
    if dtype.state[1] not in ("<",">"):
        raise ValueError("unsupported byte order")
    if type(raw) is str:
        raw=raw.encode("latin1")
    fmt=np.dtype(dtype.state[1]+dtype.args[0])
    if type(raw) not in (bytes,bytearray) or len(raw)!=math.prod(shape)*fmt.itemsize:
        raise ValueError("invalid array length")
    return np.frombuffer(raw,dtype=fmt).reshape(shape,order=order)


def convert(data, output):
    fields=parse(data)
    vertices=numeric(fields["v_template"],(5023,3),("f4","f8"))
    modes=numeric(fields["shapedirs"],(5023,3,400),("f4","f8"))
    faces=numeric(fields["f"],(9976,3),("i4","u4","i8","u8"))
    if faces.min()<0 or faces.max()>=len(vertices):
        raise ValueError("invalid triangle index")
    positions=np.ascontiguousarray(vertices,dtype="<f4")
    basis=np.ascontiguousarray(modes.transpose(2,0,1),dtype="<f4")
    if not np.isfinite(positions).all() or not np.isfinite(basis).all():
        raise ValueError("non-finite model")
    with output.open("xb") as out:
        out.write(b"FHEAD001"+hashlib.sha256(data).digest())
        positions.tofile(out)
        np.ascontiguousarray(faces,dtype="<u4").tofile(out)
        basis.tofile(out)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--confirmed-open",action="store_true",
                        help="You obtained FLAME 2023 Open and reviewed its terms at "+SOURCE)
    args=parser.parse_args()
    if not args.confirmed_open or args.source.stat().st_size>LIMIT or args.output.suffix!=".fhead":
        parser.error("Requires confirmed Open source and new .fhead output")
    if args.source.name==NAME:
        data=args.source.read_bytes()
    elif args.source.name=="FLAME2023Open.zip":
        with zipfile.ZipFile(args.source) as z:
            matches=[i for i in z.infolist() if i.filename.split("/")[-1]==NAME]
            if len(matches)!=1 or matches[0].file_size>LIMIT:
                parser.error("Expected one Open model in archive")
            data=z.read(matches[0])
    else:
        parser.error("Expected "+NAME+" or FLAME2023Open.zip")
    convert(data,args.output)
    print("Local head data SHA-256",hashlib.sha256(args.output.read_bytes()).hexdigest())


if __name__=="__main__":
    try:
        main()
    except Exception as error:
        sys.exit("No usable head data: "+str(error)[:160])
