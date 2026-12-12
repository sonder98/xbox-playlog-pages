export type LightLabVariant='A'|'B'|'C';
export type LightLabPose={yaw:number;pitch:number};
export type LightLabRow={id:string;name:string;generation:1|2;artwork:string[];code?:string;region?:string};
export function mountLightLab(stage:HTMLElement,onPose:(pose:LightLabPose)=>void,base:string):{show(row:LightLabRow):Promise<boolean>;setVariant(variant:LightLabVariant):void;setPose(yaw:number,pitch:number):void;destroy():void};
