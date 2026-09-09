// Static instructions shown to the end user before/while trying on each
// jewelry type, plus lightweight live checks (distance from camera, framing)
// that catch the most common causes of bad tracking before they become a
// "why is this misaligned" support question.

export const POSE_GUIDES = {
  earring: {
    title: "How to position your face",
    steps: [
      "Face the camera directly, or turn your head to show one ear clearly",
      "Pull hair back or tuck it behind your ears",
      "Sit about 1.5–2 feet from the camera",
      "Keep your head roughly level — avoid extreme tilting up or down",
      "Make sure your face is well lit, avoiding harsh shadows across the ear",
    ],
  },
  necklace: {
    title: "How to position yourself",
    steps: [
      "Face the camera directly with both shoulders visible",
      "Sit or stand back about 2–3 feet so shoulders and upper chest fit in frame",
      "Keep your neckline clear — avoid high collars or scarves",
      "Keep arms down; crossed arms in front of the chest block tracking",
      "Keep shoulders level (avoid leaning to one side)",
    ],
  },
};

/**
 * Lightweight live pose-quality check. Returns { ok: boolean, message: string }.
 * These are intentionally simple heuristics (not ML) — they catch the most
 * common "tracking will be unreliable" conditions: subject too close/far,
 * or key landmarks too near the frame edge (about to go out of view).
 */
export function evaluateFacePose(landmarks) {
  if (!landmarks) return { ok: false, message: "No face detected — face the camera." };

  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const eyeDist = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);

  if (eyeDist < 0.12) return { ok: false, message: "Move closer to the camera." };
  if (eyeDist > 0.4) return { ok: false, message: "Move back a little — you're too close." };

  return { ok: true, message: "Good face position ✓" };
}

export function evaluatePosePose(landmarks) {
  if (!landmarks) return { ok: false, message: "No pose detected — step back so your shoulders are visible." };

  const l = landmarks[11];
  const r = landmarks[12];
  if (!l || !r) return { ok: false, message: "Shoulders not visible — face the camera directly." };

  const shoulderWidth = Math.hypot(r.x - l.x, r.y - l.y);
  if (shoulderWidth < 0.15) return { ok: false, message: "Move closer so your shoulders are more visible." };
  if (shoulderWidth > 0.7) return { ok: false, message: "Move back — you're too close for necklace tracking." };

  const margin = 0.05;
  if (l.x < margin || r.x > 1 - margin) {
    return { ok: false, message: "Center yourself — a shoulder is near the frame edge." };
  }

  return { ok: true, message: "Good position ✓" };
}
