export function focusModal(panel:HTMLElement){
 const target=panel.querySelector<HTMLElement>('button:not([tabindex="-1"]):not(:disabled):not([hidden]),[tabindex="0"]:not([hidden])');
 target?.focus({preventScroll:true});
}
