// Adapter for an externally supplied, pinned MediaPipe Tasks Vision installation.
// No network fetch, redistributable weights or guessed physical depth here.
export async function landmarkReader(vision,fileset,modelBytes){
  const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),
    v=>v.toString(16).padStart(2,"0")).join("");
  const detector=await sha(modelBytes);
  const model=await vision.FaceLandmarker.createFromOptions(fileset,{
    baseOptions:{modelAssetBuffer:modelBytes},numFaces:2,minFaceDetectionConfidence:.5
  });
  return {
    async read(file){
      const image=await sha(await file.arrayBuffer());
      const bitmap=await createImageBitmap(file);
      try{
        const faces=model.detect(bitmap).faceLandmarks;
        if(faces.length!==1||faces[0].length!==478)throw Error("Expected one complete facial observation");
        return {width:bitmap.width,height:bitmap.height,n:1,
          landmarks:faces[0].map(({x,y,z})=>[x,y,z]),image,detector};
      }finally{bitmap.close();}
    },
    close(){model.close();}
  };
}
