import { cumulativeSum } from "../../math";
import { mergeObjects } from "../../objects";
import dayjs from "dayjs";

// One crew's climb, drawn like the scoreboard: ink axes, sun area, cream tooltip.
const INK = "#1b1630";
const DIM = "#4a4560";
const RULE = "rgba(27, 22, 48, 0.12)";
const SUN = "#ffc93c";
const FONT = "Barlow Condensed, Barlow, system-ui, sans-serif";

export function getOption(id, name, solves, awards, optionMerge) {
  const total = solves.concat(awards);
  total.sort((a, b) => new Date(a.date) - new Date(b.date));

  const times = [];
  const scores = [];
  total.forEach(t => {
    times.push(dayjs(t.date).format("MMM D, HH:mm"));
    scores.push(t.challenge ? t.challenge.value : t.value);
  });

  let option = {
    backgroundColor: "transparent",
    textStyle: { fontFamily: FONT, color: INK, fontWeight: 700 },
    animationDuration: 600,
    title: {
      left: "center",
      top: 6,
      text: "Score over time",
      textStyle: { fontFamily: FONT, fontWeight: 800, fontSize: 20, color: INK },
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: "#fff4dc",
      borderColor: INK,
      borderWidth: 3,
      padding: [8, 12],
      extraCssText: `border-radius: 12px; box-shadow: 4px 4px 0 ${INK};`,
      textStyle: { color: INK, fontFamily: FONT, fontSize: 14, fontWeight: 700 },
      axisPointer: { type: "line", lineStyle: { color: INK, width: 2, type: "dashed" } },
    },
    toolbox: {
      right: 10,
      top: 8,
      feature: { saveAsImage: { title: "Save" } },
      iconStyle: { borderColor: INK, borderWidth: 2 },
    },
    grid: { left: 16, right: 24, top: 56, bottom: 16, containLabel: true },
    xAxis: [
      {
        type: "category",
        boundaryGap: false,
        data: times,
        axisLine: { lineStyle: { color: INK, width: 3 } },
        axisTick: { show: false },
        axisLabel: { color: DIM, fontFamily: FONT, fontSize: 13, fontWeight: 700 },
      },
    ],
    yAxis: [
      {
        type: "value",
        axisLine: { show: false },
        axisLabel: { color: DIM, fontFamily: FONT, fontSize: 13, fontWeight: 700 },
        splitLine: { lineStyle: { color: RULE, type: "dashed" } },
      },
    ],
    series: [
      {
        name: name,
        type: "line",
        data: cumulativeSum(scores),
        symbol: "circle",
        symbolSize: 11,
        lineStyle: { color: INK, width: 4 },
        itemStyle: { color: SUN, borderColor: INK, borderWidth: 3 },
        areaStyle: { color: "rgba(255, 201, 60, 0.35)" },
        label: {
          show: true,
          position: "top",
          distance: 8,
          color: INK,
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 13,
        },
      },
    ],
  };

  if (optionMerge) {
    option = mergeObjects(option, optionMerge);
  }
  return option;
}
