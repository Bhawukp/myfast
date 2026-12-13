import { channels } from "@/content/channels.js";
import { PREFS_KEY } from "@/lib/prefsKey.js";

const tints = Object.fromEntries(channels.map((c) => [c.id, c.tint]));

/**
 * Runs before first paint. Marks TVs and low-power devices on <html> (CSS and the ambient light read it)
 * and restores the last channel's accent so the UI never flashes the wrong colour.
 */
export const BOOT_SCRIPT = `(function(){try{
var d=document.documentElement,n=navigator,ua=n.userAgent;
var tv=/SMART-TV|SmartTV|Tizen|Web0S|webOS|NetCast|HbbTV|BRAVIA|AFT[A-Z]|CrKey|GoogleTV|Android TV/i.test(ua)||/[?&]tv(=|&|$)/.test(location.search);
if(tv)d.dataset.device="tv";
if(tv||(n.deviceMemory&&n.deviceMemory<=2)||(n.hardwareConcurrency&&n.hardwareConcurrency<=2)||(n.connection&&n.connection.saveData))d.dataset.power="low";
var t=${JSON.stringify(tints)}[(JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}")||{}).lastChannel];
if(t)d.dataset.tint=t;
}catch(e){}})();`;
