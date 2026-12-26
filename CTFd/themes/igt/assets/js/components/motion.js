// Whether to play the rendered motion marks (design/motion). When not, the
// templates show each clip's last frame as a still instead.

function alphaVideo() {
  // VP9 with alpha plays in Chromium and Firefox. Safari decodes the VP9 but
  // drops the alpha, which would paint a black square.
  const ua = navigator.userAgent;
  const safari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|Firefox\//.test(ua);
  if (safari) return false;
  const v = document.createElement("video");
  return !!v.canPlayType && v.canPlayType('video/webm; codecs="vp9"') !== "";
}

const ALPHA = alphaVideo();

export function motionOk() {
  if (!ALPHA) return false;
  if (document.documentElement.dataset.calm === "1") return false;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
