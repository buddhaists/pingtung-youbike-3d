// 屏東縣官方費率試算（元）。min 為騎乘分鐘數
export function fare(min, { ebike = false, tpass = false, subsidy = false } = {}) {
  const n = Math.max(1, Math.ceil(min / 30));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    if (ebike) sum += i === 0 && tpass ? 0 : i < 4 ? 20 : 40;
    else if (i === 0 && (tpass || subsidy)) sum += 0;
    else { const k = i < 8 ? 0 : i < 16 ? 1 : 2; sum += (subsidy ? [10, 20, 40] : [12, 24, 48])[k]; }
  }
  return sum;
}
