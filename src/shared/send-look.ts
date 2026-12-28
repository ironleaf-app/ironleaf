// How a page that is sent looks: Ironleaf's own paper, letters and one colour, by day and after dark, on a phone and on a
// wide screen. It opens in somebody else's browser, so it leans only on what every current one has.

const INKS = {
  day: '--desk:#e2dccd;--sheet:#f8f5ec;--sheet-2:#f1ede0;--rule:#cdc5b2;--rule-2:#e0dacb;--ink:#1b1d23;--ink-2:#45464b;--ink-3:#66645e;--leaf:#235b45;--leaf-2:#1a4736;--on-leaf:#f8f5ec;--wash:#dde5d6;--red:#9c2f24;--hi:#f3e3a2;--hi-green:#cfe3bd;--hi-blue:#c9dcec;--hi-pink:#f2ccd0;--hi-purple:#ddd0ea;--hi-orange:#f5d2ab;--hi-grey:#e4dfd1;--lift:0 0 0 1px rgb(72 60 34 / .09),0 1px 1px rgb(72 60 34 / .1),0 12px 28px -16px rgb(72 60 34 / .4)',
  dark: '--desk:#14171a;--sheet:#1f2428;--sheet-2:#262c31;--rule:#3a4249;--rule-2:#2b3137;--ink:#ebe6da;--ink-2:#bfbbaf;--ink-3:#9b988f;--leaf:#82c4a0;--leaf-2:#9ad4b4;--on-leaf:#14201a;--wash:#274034;--red:#f0917f;--hi:#6a5c23;--hi-green:#3c5a35;--hi-blue:#2f4c66;--hi-pink:#66363f;--hi-purple:#4d3d66;--hi-orange:#6b4620;--hi-grey:#43474a;--lift:0 0 0 1px rgb(0 0 0 / .4),0 12px 28px -16px rgb(0 0 0 / .8)',
};

/** A table told a row at a time, each cell with its column's name, for where there is no room for it across. */
const stacked = (t: string): string => `${t} :is(table,tbody,tr,td){display:block;width:auto}
${t} thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
${t} tr{padding:10px 0 12px;border-bottom:1px solid var(--rule)}
${t} td{padding:4px 0;border:0;text-align:start}
${t} td[data-h]:not(:empty)::before{content:attr(data-h);display:block;font:400 14px/1.5 var(--fact);color:var(--ink-3)}
${t} td.first{font-weight:600}
${t} td.none{display:none}
${t} td.do-in{width:auto}`;

export const LOOK = `
:root{color-scheme:light dark;${INKS.day};--head:'Besley',Rockwell,Georgia,serif;--prose:'Source Serif',Georgia,'Times New Roman',serif;--fact:'iA Quattro',Consolas,ui-monospace,monospace}
@media (prefers-color-scheme:dark){:root{${INKS.dark}}}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:var(--desk);color:var(--ink);font:400 18px/1.62 var(--prose);overflow-wrap:break-word}
main{container:page/inline-size;max-width:820px;margin:0 auto;padding:44px clamp(20px,8vw,88px) 0;background:var(--sheet);box-shadow:var(--lift);min-height:100vh}
@media (min-width:900px){main{margin:36px auto 60px;border-radius:3px;min-height:0}}
main.wide{max-width:1240px}
main.wide>:not(.tb,.bar,header),main.wide .how{max-width:644px}
header{padding-bottom:22px;margin-bottom:28px;border-bottom:1px solid var(--rule)}
.who,.by{margin:0;font:400 15px/1.5 var(--fact);color:var(--ink-3)}
.by b{color:var(--ink);font-weight:700}
h1{margin:6px 0 10px;font:600 clamp(28px,6.4vw,38px)/1.16 var(--head);letter-spacing:-.012em;text-wrap:balance}
h2,h3,h4{margin:34px 0 8px;font:600 23px/1.28 var(--head);text-wrap:balance}
h3{font-size:19px;margin-top:26px}
h4{font-size:17px;margin-top:22px}
.says{margin:14px 0;font-size:19px;white-space:pre-line}
.how{margin:14px 0 0;color:var(--ink-2);font-size:16.5px}
p{margin:0 0 14px}
ul,ol{margin:0 0 14px;padding-inline-start:26px}
li{margin:5px 0}
li>ul,li>ol{margin:4px 0 0}
li.t{list-style:none;position:relative;margin-inline-start:-26px;padding-inline-start:36px}
li.t>.tk{position:absolute;inset-inline-start:0;top:3px}
.in{margin:4px 0 0}
blockquote{margin:0 0 16px;padding:2px 0 2px 18px;border-inline-start:3px solid var(--rule);color:var(--ink-2)}
blockquote>:last-child{margin-bottom:0}
.ttl{font:600 17px/1.4 var(--head);color:var(--ink)}
pre{margin:0 0 16px;padding:12px 14px;background:var(--sheet-2);border-radius:3px;font:400 14px/1.55 var(--fact);white-space:pre-wrap}
code{font:400 .88em var(--fact);background:var(--sheet-2);padding:1px 4px;border-radius:2px}
hr{border:0;border-top:1px solid var(--rule);margin:26px 0}
mark{background:var(--hi);color:inherit;padding:0 .1em;border-radius:1px}
${['green', 'blue', 'pink', 'purple', 'orange', 'grey'].map((c) => `mark.${c}{background:var(--hi-${c})}`).join('')}
kbd{font:400 .85em var(--fact);border:1px solid var(--rule);border-radius:3px;padding:0 5px}
figure{margin:0 0 16px}
img{display:block;max-width:100%;height:auto;border-radius:2px}
.tb{margin:0 0 20px}
table{width:100%;border-collapse:collapse;font-size:16.5px}
th,td{padding:9px 10px;border-bottom:1px solid var(--rule-2);text-align:start;vertical-align:top}
th{font:600 14.5px/1.4 var(--head);color:var(--ink-2);border-bottom:1px solid var(--rule)}
td.long{overflow-wrap:anywhere}
td.short{white-space:nowrap}
.r{text-align:end}.c{text-align:center}
tr.sum td{font-weight:600;border-top:1px solid var(--rule)}

.g{display:inline-block;vertical-align:baseline;max-width:100%}
.g input:not([type=radio],[type=checkbox]),.g textarea,.g select,#who{appearance:none;min-height:40px;max-width:100%;padding:5px 9px;border:0;border-bottom:2px solid var(--leaf);border-radius:3px 3px 0 0;background:var(--wash);color:var(--ink);font:400 16.5px/1.45 var(--fact);transition:background-color .15s}
.g input[type=text]{width:13em;field-sizing:content;min-width:9em}
.g input[inputmode=decimal]{min-width:6em;width:7em}
.g select{padding-inline-end:26px}
.g textarea{display:block;width:100%;min-height:96px;field-sizing:content;resize:vertical}
.g:has(textarea){display:block;margin:6px 0}
td .g,td .g input[type=text],td .g textarea{width:100%;min-width:0}
td .g input[type=text]{min-width:4.5em}
td .g textarea{min-height:44px}
.g ::placeholder,#who::placeholder{color:var(--ink-3);opacity:1;font-style:italic;font-family:var(--prose)}
.g :is(input,textarea,select):not(:placeholder-shown):not([type=radio],[type=checkbox],[type=date],select){background:transparent}
:focus-visible{outline:2px solid var(--leaf);outline-offset:2px}
.ch{display:inline-flex;flex-wrap:wrap;gap:0 18px;vertical-align:baseline}
.ch label{font:400 16.5px/40px var(--fact);cursor:pointer}

td .ch{flex-direction:column}
td .ch label{line-height:34px}
input[type=radio],input[type=checkbox]{accent-color:var(--leaf);width:21px;height:21px;margin:0;cursor:pointer}
.ch input{vertical-align:-4px;margin-inline-end:7px}
input:disabled{cursor:default}
.tk{vertical-align:-4px;margin-inline-end:8px}
td .tk{margin-inline-end:7px}
.name{display:block;margin:20px 0 0;font:600 16px/1.4 var(--head)}
.name input{display:block;width:min(100%,340px);margin-top:6px}

.w[contenteditable]{white-space:normal;border-radius:2px;outline-offset:4px;transition:background-color .15s;cursor:text}
.w[contenteditable]:hover{background:var(--sheet-2)}
.w[data-new]{background:var(--wash);box-shadow:0 0 0 3px var(--wash)}
[data-l]{position:relative}
.do{position:absolute;inset-inline-start:calc(100% + 8px);top:0;display:flex;flex-direction:column-reverse;align-items:flex-start;white-space:nowrap}
.do button,.quiet{appearance:none;border:0;background:none;padding:3px 7px;border-radius:3px;font:500 14px/1.5 var(--head);color:var(--leaf);cursor:pointer}
.do button{opacity:0;transition:opacity .15s}
[data-l]:hover>.do button,.do:focus-within button,body[data-say] .do button,.do button[data-on]{opacity:1}
.do button:hover,.quiet:hover{background:var(--wash)}
.do-in{padding:0;width:0;position:relative}
.say{margin:6px 0 14px;padding:4px 0 4px 14px;border-inline-start:3px solid var(--leaf);animation:in .18s ease-out}
.say label{display:block;font:400 14px/1.5 var(--fact);color:var(--ink-3)}
.say textarea{display:block;width:100%;min-height:64px;field-sizing:content;margin-top:4px;padding:8px 10px;border:1px solid var(--rule);border-radius:3px;background:var(--sheet);color:var(--ink);font:400 17px/1.5 var(--prose);resize:vertical}
.say textarea::placeholder{color:var(--ink-3);opacity:1}
@keyframes in{from{opacity:0;transform:translateY(-4px)}}

.bar{position:sticky;bottom:0;z-index:2;display:flex;align-items:center;flex-wrap:wrap;gap:6px 14px;margin:34px calc(clamp(20px,8vw,88px)*-1) 0;padding:12px clamp(20px,8vw,88px) calc(12px + env(safe-area-inset-bottom));background:var(--sheet);border-top:1px solid var(--rule)}
.bar p{flex:1 1 150px;margin:0;font:400 15px/1.4 var(--fact);color:var(--ink-2)}
.bar .main{appearance:none;min-height:46px;padding:9px 20px;border:0;border-radius:3px;background:var(--leaf);color:var(--on-leaf);font:600 17px/1.3 var(--head);cursor:pointer;transition:background-color .15s,transform .12s}
.bar .main:hover{background:var(--leaf-2)}
.bar .main:active{transform:translateY(1px)}
#done{margin:28px 0 0;padding:18px 20px;border:1px solid var(--leaf);border-radius:3px;background:var(--sheet);scroll-margin-bottom:120px;animation:in .22s ease-out}
#done h2{margin:0 0 6px}
#done p{margin:0 0 8px}
#done p:last-child{margin:0}
.fine{margin:26px 0 0;font:400 14px/1.55 var(--fact);color:var(--ink-3)}
.off{margin:0 0 18px;padding:12px 16px;border-inline-start:3px solid var(--red);background:var(--sheet-2)}
.late{color:var(--red)}
@container page (width < 800px){
${stacked('.many')}
}
@container page (width < 540px){
.do{position:static;justify-content:flex-end;height:0;overflow:visible}
body[data-say] .do{height:auto}
body:not([data-say]) .do button:not([data-on]){display:none}
.do:has([data-on]){height:auto}
${stacked('.stack')}
.g:not(:has(.ch,select,[type=date],[inputmode])){display:block}
.g input[type=text]:not([inputmode]){width:100%;margin-top:3px}
.bar .main{flex:1 1 100%}
}
@media (pointer:coarse){.ch label{line-height:46px}.g input:not([type=radio],[type=checkbox]),.g select{min-height:46px}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
@media print{body{background:none}main{box-shadow:none;margin:0;padding:0;max-width:none}.bar,.do,.how{display:none!important}}
`.replace(/\n+/g, '\n').trim();
