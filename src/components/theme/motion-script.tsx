/** Sets `data-motion` before the first paint, so nothing jumps. */
export function MotionScript() {
  const code = `(function(d){var s;try{s=localStorage.getItem("ordenfi:motion")}catch(e){}d.dataset.motion=s||(matchMedia("(prefers-reduced-motion: reduce)").matches?"off":"on")})(document.documentElement)`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
