// css.mjs — the grid view's rules, adopted through document.adoptedStyleSheets (the shell CSP allows no inline <style>; CSSOM is not
// governed by it). Colours are tokens.css. Panes are a CSS grid whose columns come from the state's fractions.
export const CSS = `
${/* full bleed: the shell's body is a 1024 px column with 48 px padding (tokens.css); here it is the viewport, edge to edge, header and footer gone */''}
body.gridv{max-width:none;padding:0;height:100dvh;box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden}
body.gridv #app{flex:1;min-height:0;display:flex;flex-direction:column}
${/* the shell header's row goes to the panes: its pages are the sidebar's last rows, its New Session is the sidebar's + */''}
body.gridv .hdr,body.gridv .termfab,body.gridv .tabs,body.gridv footer{display:none}
${/* sidebar | its edge (the resize handle, a hairline) | main */''}
#grid{display:grid;grid-template-columns:var(--gsb,256px) 0px minmax(0,1fr);flex:1;min-height:0}
#gsb{display:flex;flex-direction:column;min-width:0;overflow:hidden;border-right:1px solid var(--pop)}
#gsb .ghd{display:flex;align-items:center;gap:4px;height:44px;padding:0 8px 0 18px;flex-shrink:0}#gsb .gg{margin:0}
#gsb .ghd b{flex:1;font:600 15px var(--sans)}#gsb .ghd b::before{content:'>_';margin-right:8px;font:700 15px var(--mono);color:var(--ok)}
#gsb .glist{position:relative;flex:1;overflow-y:auto;padding:0 8px 12px;scrollbar-width:thin;scrollbar-color:var(--pop) transparent}#gsb .glist p{padding:16px 10px;color:var(--mut)}
#gsb summary{list-style:none;min-height:0;gap:8px;padding:16px 10px 6px;font:500 12px/16px var(--sans);color:var(--mut)}#gsb summary::-webkit-details-marker{display:none}
#gsb [data-k="Your turn"]>summary{color:var(--warn)}#gsb summary span{color:var(--mut)}#gsb .gg:not([open])>summary::after{content:'hidden';color:var(--dim)}
#gsb .gr{position:relative;display:grid;grid-template-columns:7px minmax(0,1fr) auto;align-items:center;column-gap:10px;min-height:32px;box-sizing:border-box;padding:5px 10px;border-radius:6px;cursor:pointer;user-select:none;color:var(--fg2);outline-offset:-2px}
#gsb .gr:is([data-state=idle],[data-state=paused]){color:var(--mut)}#gsb .gr:hover{background:var(--card2)}#gsb .gduo.on .gr:hover{background:var(--pop)}#gsb .gr[aria-current]{background:var(--pop);color:var(--fg)}
.lb,#gsb .gr .lb{min-width:0;font:500 13px/20px var(--sans);color:inherit;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#gsb .gr .grn{grid-column:2/4;display:flex;min-width:0}#gsb .gr .grn input{flex:1;min-width:0;min-height:0;height:20px;box-sizing:border-box;padding:0 6px;font:500 13px var(--sans);line-height:18px;background:var(--card2);color:var(--fg);border:1px solid var(--bd);border-radius:5px;outline-offset:-2px}
#gsb .fst,#gpick .fst{margin:0;font:400 12px var(--sans);font-variant-numeric:tabular-nums;color:var(--mut)}#gsb [data-state=needs-you] .fst{color:var(--warn)}
#gsb .fsnip{grid-column:2/4;font:400 12px/17px var(--sans);color:var(--mut)}
${/* on hover (or with the keyboard in the row) the actions take the place of the age; the row keeps its height */''}
.gacts{display:none;margin:-4px -6px -4px 0}#gsb .gr:is(:hover,:focus-within) .gacts{display:flex}#gsb .gr:is(:hover,:focus-within)>.fst{display:none}
#gsb .gacts .gib{width:24px;height:24px}#gsb .gkill:hover{color:var(--bad)}
${/* service row: one line hanging off the agent above by an elbow drawn from the dot column (left 10 + 7/2); by state there is no agent to hang it from */''}
#gsb .gr.gsvc{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;position:relative;padding:2px 10px 6px 27px;min-height:22px}
#gsb .gr:has(+ .gsvc)::after{content:'';position:absolute;left:13px;top:24px;bottom:0;border-left:1px solid var(--bd2)}
#gsb .gsvc:has(+ .gsvc)::after{top:50%}
#gsb .gsvc::before{content:'';position:absolute;left:13px;top:0;height:calc(50% - 2px);width:9px;border-left:1px solid var(--bd2);border-bottom:1px solid var(--bd2);border-bottom-left-radius:5px}
#gsb [data-k=Services] .gsvc{padding-left:10px}#gsb [data-k=Services] .gsvc::before,#gsb [data-k=Services] .gsvc::after{display:none}
#gsb .gsvc .lb{font:11px var(--mono);color:var(--dim);flex-shrink:0}
#gsb .gwins{display:flex;gap:4px;min-width:0;flex:1;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 14px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 14px),transparent)}#gsb .gwin{font:10.5px/16px var(--mono);color:var(--mut);padding:0 5px;border:1px solid var(--bd);border-radius:4px;white-space:nowrap}
#gsb .gr.gsvc{cursor:default}#gsb .gr.gsvc:hover{background:none}
#gsb .gwin[data-up="1"]::before{content:'';display:inline-block;width:5px;height:5px;margin:0 4px 1px 0;border-radius:50%;background:var(--ok);vertical-align:middle}#gsb .gwin[data-up="0"]{border-style:dashed;color:var(--dim)}
#gsb .gsvc[data-up="0"] .lb,#gsb .gsvc[data-up="0"] .gwins{opacity:.55}#gsb .gsst{font:11px var(--mono);color:var(--mut);flex-shrink:0}#gsb .gsst[data-close]{color:var(--warn)}#gsb .gsvc .gkill{margin-left:auto;width:20px;height:20px;opacity:0}#gsb .gsvc:is(:hover,:focus-within) .gkill{opacity:1}#gsb .gsvc .gkc{flex-basis:100%}
.gdot{width:7px;height:7px;border-radius:50%;flex-shrink:0;background:var(--dim)}.gdot[data-state=working]{background:var(--ok)}.gdot[data-state=needs-you]{background:var(--warn)}
#gh-sb,.gh{cursor:col-resize;box-shadow:inset 1px 0 var(--pop);touch-action:none}#gh-sb{width:5px;margin-left:-3px;z-index:1;box-shadow:none}.gw .gh{grid-row:1/-1}:is(.gh,#gh-sb):hover,#grid.drag .gh{background:var(--pop)}
${/* the hidden sidebar and the grid's motion are in tokens.css (Grid motion and nav): this route sits at its 15 kB budget */''}
#gmain{position:relative;display:flex;flex-direction:column;min-width:0;min-height:0}
.gw{flex:1;min-height:0;display:grid;grid-auto-rows:minmax(0,1fr);gap:0;overflow:hidden}
.gw[hidden]{display:none}
.gp{display:flex;flex-direction:column;min-width:0;min-height:0;box-shadow:0 -1px var(--pop)}
${/* the bar (.gph), the pages and the Split list are styled in tokens.css (Grid chrome), for the budget */''}
.gfr{flex:1;width:100%;border:0;background:var(--bg);min-height:0}
#grid.drag iframe{pointer-events:none}
#grid.tabdrag .gw:not([hidden]),#grid.tabdrag .gempty{outline:2px dashed var(--mut);outline-offset:-3px;cursor:copy}#gsb .gr.dragging{opacity:.5}
#gsb .gdb{box-shadow:inset 0 2px 0 var(--ring)}#gsb .gda{box-shadow:inset 0 -2px 0 var(--ring)}
.gpark,.gempty{display:flex;align-items:center;justify-content:center;gap:8px;height:100%;color:var(--mut);font:14px var(--sans)}
[data-view=grid-phone]{padding:24px 8px;color:var(--mut);font:15px var(--sans)}
`;
