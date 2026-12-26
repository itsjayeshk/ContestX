export function extra(platform:string,body:unknown,now?:number,days?:number):{
 rows:Array<{id:string;name:string;startTime:string;endTime:string;url:string}>;
 skipped:number;
};
