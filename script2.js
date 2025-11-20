import { FaceLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest";

const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

async function init() {
  // Load the wasm fileset for MediaPipe Tasks Vision
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
  );

  const faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task`
    },
    runningMode: "VIDEO",
    numFaces: 1,
    outputIrisLandmarks: true
  });

  // Open camera
  const stream = await navigator.mediaDevices.getUserMedia({ video: true });
  video.srcObject = stream;
  // Ensure playback starts (some browsers require an explicit play())
  await video.play().catch(() => {});

  function normalize(v) {
    const len = Math.hypot(v.x, v.y, v.z);
    if (!len) return { x: 0, y: 0, z: 0 };
    return { x: v.x / len, y: v.y / len, z: v.z / len };
  }

  function computeGaze(landmarks) {
    // FaceMesh indices
    const OUTER = 33;   // 左眼外侧
    const INNER = 133;  // 左眼内侧
    const IRIS  = 468;  // 左眼虹膜中心

    const eyeOuter = landmarks[OUTER];
    const eyeInner = landmarks[INNER];
    const iris = landmarks[IRIS];
    if (!eyeOuter || !eyeInner || !iris) return { x: 0, y: 0, z: 0 };

    const eyeCenter = {
      x: (eyeOuter.x + eyeInner.x) / 2,
      y: (eyeOuter.y + eyeInner.y) / 2,
      z: (eyeOuter.z + eyeInner.z) / 2
    };

    const irisVector = {
      x: iris.x - eyeCenter.x,
      y: iris.y - eyeCenter.y,
      z: iris.z - eyeCenter.z
    };

    return normalize(irisVector);
  }

  const POINTER_SIZE = 12; // px (keep in sync with CSS)
  // Smoothed pointer position to reduce jitter
  let smoothedPointer = { x: canvas.width / 2, y: canvas.height / 2 };
  const SMOOTH_ALPHA = 0.15; // smoothing factor (0..1) higher = less smoothing
  const SENSITIVITY = Math.min(canvas.width, canvas.height) * 0.9; // pixels
  // Trail buffer for gaze path (keep large so path persists)
  const TRAIL_MAX = 10000; // maximum number of trail points to keep (very large)
  const gazeTrail = []; // array of {x, y}

  function updatePointerFromGaze(gaze) {
    // Map normalized gaze vector to canvas pixel coordinates
    // gaze.x: positive -> look right, gaze.y: positive -> look down
    const targetX = canvas.width / 2 + gaze.x * SENSITIVITY;
    const targetY = canvas.height / 2 + gaze.y * SENSITIVITY;

    smoothedPointer.x = smoothedPointer.x * (1 - SMOOTH_ALPHA) + targetX * SMOOTH_ALPHA;
    smoothedPointer.y = smoothedPointer.y * (1 - SMOOTH_ALPHA) + targetY * SMOOTH_ALPHA;

    // Clamp to full canvas bounds (0 to canvas width/height for full coverage)
    const clampedX = Math.max(0, Math.min(canvas.width, smoothedPointer.x));
    const clampedY = Math.max(0, Math.min(canvas.height, smoothedPointer.y));
    
    // Flip X coordinate horizontally for mirrored canvas (scale(-1,1) transform)
    const flippedX = canvas.width - clampedX;
    
    // Add to trail (push newest at end). Keep length bounded.
    gazeTrail.push({ x: flippedX, y: clampedY });
    if (gazeTrail.length > TRAIL_MAX) gazeTrail.shift();
  }

  let lastTime = 0;

  function loop(ts) {
    if (ts - lastTime > 33) {  // ≈30 FPS
      lastTime = ts;

      // detectForVideo returns a result (no callback)
      const result = faceLandmarker.detectForVideo(video, ts);
      if (result && result.faceLandmarks && result.faceLandmarks.length > 0) {
        const landmarks = result.faceLandmarks[0];
        const gaze = computeGaze(landmarks);

          // Update DOM with gaze values (format to 3 decimal places)
          const gx = document.getElementById('gaze-x');
          const gy = document.getElementById('gaze-y');
          const gz = document.getElementById('gaze-z');
          const status = document.getElementById('status');
          if (gx) gx.textContent = gaze.x.toFixed(3);
          if (gy) gy.textContent = gaze.y.toFixed(3);
          if (gz) gz.textContent = gaze.z.toFixed(3);
          if (status) status.textContent = 'Loading';

          console.log("Gaze:", gaze);
          // move the pointer according to gaze
          updatePointerFromGaze(gaze);

        // Draw video with horizontal flip to correct mirroring
        if (ctx) {
          ctx.save();
          ctx.scale(-1, 1);
          ctx.drawImage(video, -canvas.width, 0, canvas.width, canvas.height);
          ctx.restore();
        }

        // Draw gaze trail as a single smooth persistent curve (Catmull-Rom -> cubic Bézier)
        if (ctx && gazeTrail.length > 0) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          const n = gazeTrail.length;

          ctx.strokeStyle = 'rgba(87,255,128,1)'; // solid, no fading
          ctx.lineWidth = 3;

          if (n === 1) {
            const p = gazeTrail[0];
            ctx.beginPath();
            ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(87,255,128,1)';
            ctx.fill();
          } else if (n === 2) {
            ctx.beginPath();
            ctx.moveTo(gazeTrail[0].x, gazeTrail[0].y);
            ctx.lineTo(gazeTrail[1].x, gazeTrail[1].y);
            ctx.stroke();
          } else {
            // For Catmull-Rom spline, convert each segment between P1->P2 to a cubic Bezier
            // Formula for control points:
            // B1 = P1 + (P2 - P0) / 6
            // B2 = P2 - (P3 - P1) / 6

            ctx.beginPath();
            // start at first point
            ctx.moveTo(gazeTrail[0].x, gazeTrail[0].y);

            for (let i = 0; i < n - 1; i++) {
              const p0 = i - 1 >= 0 ? gazeTrail[i - 1] : gazeTrail[i];
              const p1 = gazeTrail[i];
              const p2 = gazeTrail[i + 1];
              const p3 = i + 2 < n ? gazeTrail[i + 2] : p2;

              // compute control points
              const b1x = p1.x + (p2.x - p0.x) / 6;
              const b1y = p1.y + (p2.y - p0.y) / 6;
              const b2x = p2.x - (p3.x - p1.x) / 6;
              const b2y = p2.y - (p3.y - p1.y) / 6;

              ctx.bezierCurveTo(b1x, b1y, b2x, b2y, p2.x, p2.y);
            }

            ctx.stroke();
          }

          ctx.restore();
        }

        // Draw iris point if available
        const iris = landmarks[468];
        if (iris && ctx) {
          ctx.fillStyle = "red";
          ctx.beginPath();
          ctx.arc(iris.x * canvas.width, iris.y * canvas.height, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
}

init().catch(err => {
  console.error('Initialization error:', err);
  // Inform the user in a non-intrusive way
  const el = document.getElementById('message');
  if (el) el.textContent = '初始化失败，请查看控制台错误详情。';
});

