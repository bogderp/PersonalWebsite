// Inline, right after the acts: it must run before any module script (spine, timeline, director) reads the beats.
// Without ?mfg=3 the manufacturing act's third beat and its timeline ticks leave the DOM.
export const HIDE_SPIKE_BEATS = `(function(){
if(new URLSearchParams(location.search).get("mfg")==="3")return;
document.querySelectorAll('article.beat[data-formation="factory"][data-focus="3"]').forEach(function(b){
if(b.id)document.querySelectorAll('nav.timeline a[href="#'+b.id+'"]').forEach(function(a){var li=a.closest("li");if(li)li.remove();});
b.remove();});
document.querySelectorAll("article.beat").forEach(function(b,i){b.dataset.beat=String(i);});
})();`;
