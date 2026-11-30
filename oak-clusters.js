import { byPrecedence } from "./ribbon-order.js";
export const clusterEligible = (id) => [0,1,6,7,8,1045].includes(id);
export const maxAwards = 21;

// HRC Army device and oak leaf cluster wear chart, notes 1 and 2.
// Each ribbon counts once. Four clusters fit per bar.
export function ribbonBars(ids, counts) {
  const bars = [];
  for (const id of [...ids].sort(byPrecedence)) {
    const n = counts?.[id];
    const total = clusterEligible(id) && Number.isInteger(n) && n >= 1 && n <= maxAwards ? n : 1;
    let ribbons = 1;
    const devices = (extra) => Math.floor(extra / 5) + extra % 5;
    while (devices(total - ribbons) > 4 * ribbons) ribbons++;
    const extra = total - ribbons;
    const metals = [...Array(Math.floor(extra / 5)).fill("silver"), ...Array(extra % 5).fill("bronze")];
    for (let r = 0; r < ribbons; r++) bars.push({ id, total, metals: metals.splice(0, 4) });
  }
  return bars;
}

// Artwork is drawn in ribbon millimetres. The stem faces the wearer's right.
export function decoratedRibbon(image, metals) {
  const canvas = document.createElement("canvas");
  canvas.width = 704;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / 34.925, canvas.height / 9.525);
  metals.forEach((metal, i) => {
    ctx.save();
    ctx.translate(17.4625 + (i - (metals.length - 1) / 2) * 8.35, 4.7625);
    ctx.scale(7.9375 / 100, 7.9375 / 100);
    const silver = metal === "silver";
    const light = silver ? "#fafaf7" : "#f0c08b";
    const dark = silver ? "#55595b" : "#5e361e";
    const relief = ctx.createLinearGradient(0, -17, 3, 19);
    relief.addColorStop(0, light);
    relief.addColorStop(.48, silver ? "#9da2a3" : "#a6784c");
    relief.addColorStop(1, dark);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-49, 12); ctx.quadraticCurveTo(-20, 9, 28, -5); ctx.stroke();
    const leaf = new Path2D("M0 0 Q6 -9 12 -6 Q15 -17 22 -10 Q29 -19 33 -10 Q42 -13 49 0 Q41 10 34 6 Q29 16 23 8 Q15 15 12 6 Q6 9 0 0Z");
    for (const [x,y,angle,length] of [[-35,9,-.72,.82],[-30,8,.36,.9],[-13,4,-.52,1],[0,0,-.05,1]]) {
      ctx.save(); ctx.translate(x,y); ctx.rotate(angle); ctx.scale(length,length);
      ctx.fillStyle = relief; ctx.fill(leaf); ctx.lineWidth = 1.5; ctx.stroke(leaf);
      ctx.strokeStyle = light; ctx.beginPath(); ctx.moveTo(1,0); ctx.lineTo(43,-1); ctx.stroke(); ctx.restore();
    }
    for (const [x,y] of [[-34,1],[-25,15],[-15,11]]) {
      ctx.beginPath(); ctx.ellipse(x,y,4,5,-.5,0,Math.PI*2); ctx.fillStyle = relief; ctx.fill(); ctx.lineWidth=1; ctx.stroke();
    }
    ctx.restore();
  });
  return canvas;
}
