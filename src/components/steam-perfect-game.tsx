import badgeUrl from '../assets/steam-perfect-game-v2.webp';

export function SteamPerfectBadge(){
 return <img className="steam-perfect-game-icon" data-steam-badge="complete" src={badgeUrl} alt="" aria-hidden="true" width={960} height={394} decoding="async" draggable={false}/>;
}
export const SteamPerfectGameArt=SteamPerfectBadge;

export function SteamCompletionOrnament({variant='cover'}:{variant?:'card'|'cover'}){
 return <span className={'steam-completion-ornament has-laurel'+(variant==='card'?' steam-card-ornament':'')} data-laurel-variant={variant} aria-hidden="true">
  <SteamPerfectBadge/>
 </span>;
}
