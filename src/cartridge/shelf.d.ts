export type ShelfRow={id:string;name:string;kind:import('../cartridge-preferences').CartridgeKind;artwork:string[];quickArtwork?:string[];code?:string;region?:string};
export function mountCartridgeShelf(host:HTMLElement,rows:ShelfRow[],selectedId:string,onSelect:(id:string)=>void,modelBase:string):{update(rows:ShelfRow[],id:string):void;destroy():void};
