/** Sets `data-motion` before the first paint, so nothing jumps.
    `data-whole` asks for the full layout at once when the browser must land on an exact place: a #link, a reload or Back.
    `data-light` keeps the light drawing of a device already seen to be slow. */
export function MotionScript() {
  const code = `(function(d){var s;try{s=localStorage.getItem("ordenfi:motion")}catch(e){}d.dataset.motion=s||(matchMedia("(prefers-reduced-motion: reduce)").matches?"off":"on");var n=performance.getEntriesByType("navigation")[0];if(location.hash||!n||n.type!=="navigate")d.dataset.whole="";try{if(sessionStorage.getItem("ordenfi:light"))d.dataset.light=""}catch(e){}})(document.documentElement)`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
