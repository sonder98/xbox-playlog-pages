/** User-selected color scheme. Kept independent of encrypted Xbox data. */
export type PlaylogTheme='dark'|'light';
export type ThemePreference=PlaylogTheme|'system';
export const THEME_STORAGE_KEY='xbox-playlog-theme-override';
export const THEME_BAR_COLORS={dark:'#0F0F0F',light:'#F4F6F3'} as const;

export function normalizeThemePreference(value:unknown):ThemePreference {
  return value==='light'||value==='dark'?value:'system';
}
export function readThemePreference(storage?:Pick<Storage,'getItem'>):ThemePreference {
  try{return normalizeThemePreference((storage??localStorage).getItem(THEME_STORAGE_KEY));}
  catch{return 'system';}
}
export function saveThemePreference(theme:ThemePreference,storage?:Pick<Storage,'setItem'>):void {
  try{(storage??localStorage).setItem(THEME_STORAGE_KEY,theme);}
  catch{/* Private browsing / quota failure must not block the visual switch. */}
}
export function applyTheme(theme:PlaylogTheme,doc:Document=document):void {
  doc.documentElement.dataset.theme=theme;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content',THEME_BAR_COLORS[theme]);
}

export function resolveTheme(preference:ThemePreference):PlaylogTheme {
  if(preference!=='system')return preference;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches?'light':'dark';
}
export function watchSystemTheme(update:()=>void){
  const query=window.matchMedia?.('(prefers-color-scheme: light)');
  if(query?.addEventListener)query.addEventListener('change',update);
  else query?.addListener?.(update);
  window.addEventListener('pageshow',update);
  document.addEventListener('visibilitychange',update);
  return ()=>{
    if(query?.removeEventListener)query.removeEventListener('change',update);
    else query?.removeListener?.(update);
    window.removeEventListener('pageshow',update);
    document.removeEventListener('visibilitychange',update);
  };
}
