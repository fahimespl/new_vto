import {
  FilesetResolver,
  FaceLandmarker,
  PoseLandmarker,
} from "@mediapipe/tasks-vision";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";

export async function initTrackers() {
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);

  const faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      delegate: "GPU",
    },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFacialTransformationMatrixes: true,
  });

  const poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
      delegate: "GPU",
    },
    runningMode: "VIDEO",
    numPoses: 1,
  });

  return { faceLandmarker, poseLandmarker };
}

// Face mesh indices for ear regions (approx, MediaPipe FaceMesh 478-point topology)
export const FACE = {
  LEFT_EAR: 234,
  RIGHT_EAR: 454,
  LEFT_EYE: 33,
  RIGHT_EYE: 263,
};

// Pose indices (MediaPipe Pose)
export const POSE = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
};
