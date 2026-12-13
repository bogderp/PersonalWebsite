// ?riddle=1 only: one quiet line on the Chicago overview beat. Absent, nothing enters the DOM.
// Text matches the debug-menu hint (scenes/cheats.ts EGG_HINTS).
export const RIDDLE_TEXT = "Something's hidden here. What do helicopters do?";
export const SHOW_RIDDLE = `(function(){
if(new URLSearchParams(location.search).get("riddle")!=="1")return;
var c=document.querySelector('article.beat[data-formation="chicago"][data-camera="overview"] .beat-copy');
if(!c)return;
var p=document.createElement("p");p.className="egg-riddle";p.textContent=${JSON.stringify(RIDDLE_TEXT)};c.appendChild(p);
})();`;
