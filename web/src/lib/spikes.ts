// Inline, right after the acts: it must run before any module script (spine, timeline, director) reads the beats.
// Without ?mfg=3 the manufacturing act's third beat and its timeline ticks leave the DOM.
export const HIDE_SPIKE_BEATS = `(function(){
if(new URLSearchParams(location.search).get("mfg")==="3")return;
document.querySelectorAll('article.beat[data-formation="factory"][data-focus="3"]').forEach(function(b){
if(b.id)document.querySelectorAll('nav.timeline a[href="#'+b.id+'"]').forEach(function(a){var li=a.closest("li");if(li)li.remove();});
b.remove();});
document.querySelectorAll("article.beat").forEach(function(b,i){b.dataset.beat=String(i);});
})();`;

// ?riddle=1 only: one quiet line on the Chicago overview beat. Absent, nothing enters the DOM.
// Text matches the debug-menu hint (scenes/cheats.ts EGG_HINTS).
export const RIDDLE_TEXT = "Something's hidden here. What do helicopters do?";
export const SHOW_RIDDLE = `(function(){
if(new URLSearchParams(location.search).get("riddle")!=="1")return;
var c=document.querySelector('article.beat[data-formation="chicago"][data-camera="overview"] .beat-copy');
if(!c)return;
var p=document.createElement("p");p.className="egg-riddle";p.textContent=${JSON.stringify(RIDDLE_TEXT)};c.appendChild(p);
})();`;
