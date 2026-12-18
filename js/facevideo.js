/* FaceVideo: video face renderer: pre-generated LivePortrait loops.
 * Same public API as Face (procedural canvas face): the two are swappable;
 * main.js picks FaceVideo when the clips exist, Face otherwise.
 *
 *   await FaceVideo.available(): true if assets/idle.mp4 & assets/talking.mp4 exist
 *   FaceVideo.init(container): mounts the two video layers into the
 *                                  .portrait element of the SELF node
 *   FaceVideo.setState(mode): 'speaking' shows the talking loop, else idle
 *   FaceVideo.setMouth(v) / FaceVideo.lookAt(x, y): no-ops (API parity)
 */
const FaceVideo = (() => {
  const IDLE = 'assets/idle.mp4';
  const TALKING = 'assets/talking.mp4';
  let layers = {};
  let current = null;

  async function available() {
    try {
      const a = await fetch(IDLE, { method: 'HEAD' });
      const b = await fetch(TALKING, { method: 'HEAD' });
      return a.ok && b.ok;
    } catch (e) { return false; }
  }

  function makeLayer(src, container) {
    const v = document.createElement('video');
    v.src = src;
    v.muted = true;       // voice comes from SpeechSynthesis, clips are silent
    v.loop = true;
    v.autoplay = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.className = 'face-video';
    v.draggable = false;
    v.addEventListener('loadedmetadata', () => document.dispatchEvent(new CustomEvent('face:ready')));
    container.appendChild(v);
    v.play().catch(() => {});
    return v;
  }

  function init(container) {
    layers.idle = makeLayer(IDLE, container);
    layers.talking = makeLayer(TALKING, container);
    show('idle');
  }

  // only the front loop plays: the hidden one is paused once its fade has run
  // (.35s in main.css), so the page decodes one video instead of two
  let pauseTimer = null;
  function show(name) {
    if (current === name) return;
    current = name;
    const front = layers[name];
    if (front && front.paused) front.play().catch(() => {});
    for (const k of Object.keys(layers)) {
      layers[k].classList.toggle('front', k === name);
    }
    clearTimeout(pauseTimer);
    pauseTimer = setTimeout(() => {
      for (const k of Object.keys(layers)) if (k !== current) layers[k].pause();
    }, 400);
  }

  function setState(mode) {
    show(mode === 'speaking' ? 'talking' : 'idle');
  }

  function setMouth() {}
  function lookAt() {}

  return { available, init, setState, setMouth, lookAt };
})();
