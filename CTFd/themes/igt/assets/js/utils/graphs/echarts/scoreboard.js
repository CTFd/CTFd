import { mergeObjects } from "../../objects";
import { cumulativeSum } from "../../math";
import dayjs from "dayjs";

// Island palette: the leader in red, the rest in the biome colours.
const PALETTE = [
  "#ff3b4e",
  "#2b86b3",
  "#3fae6a",
  "#ffb21f",
  "#8b5cf6",
  "#e2553a",
  "#1fb5b0",
  "#d9733f",
  "#4fa3d9",
  "#86c34f",
];

const INK = "#1b1630";
const DIM = "#4a4560";
const RULE = "rgba(27, 22, 48, 0.12)";
const FONT = "Barlow Condensed, Barlow, system-ui, sans-serif";

export function getOption(mode, places, optionMerge) {
  const myId = Number(mode === "teams" ? window.init.teamId : window.init.userId);
  let option = {
    backgroundColor: "transparent",
    textStyle: { fontFamily: FONT, color: INK, fontWeight: 700 },
    animationDuration: 600,
    tooltip: {
      trigger: "axis",
      backgroundColor: "#fff4dc",
      borderColor: INK,
      borderWidth: 3,
      padding: [8, 12],
      extraCssText: "border-radius:12px;box-shadow:4px 4px 0 #1b1630;",
      textStyle: { color: INK, fontFamily: FONT, fontSize: 14, fontWeight: 700 },
      axisPointer: { type: "line", lineStyle: { color: INK, width: 2, type: "dashed" } },
      order: "valueDesc",
    },
    legend: {
      type: "scroll",
      orient: "horizontal",
      left: 16,
      right: 16,
      bottom: 8,
      icon: "roundRect",
      itemWidth: 14,
      itemHeight: 10,
      textStyle: { color: INK, fontFamily: FONT, fontSize: 14, fontWeight: 700 },
      pageTextStyle: { color: INK },
      pageIconColor: INK,
      pageIconInactiveColor: "#b9b4c8",
      data: [],
    },
    grid: { left: 16, right: 24, top: 56, bottom: 48, containLabel: true },
    xAxis: [
      {
        type: "time",
        boundaryGap: false,
        axisLine: { lineStyle: { color: INK, width: 3 } },
        axisTick: { show: false },
        axisLabel: { color: DIM, fontFamily: FONT, fontSize: 13, fontWeight: 700 },
        splitLine: { show: true, lineStyle: { color: RULE, type: "dashed" } },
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
    dataZoom: [
      {
        id: "dataZoomX",
        type: "slider",
        xAxisIndex: [0],
        filterMode: "filter",
        height: 16,
        top: 14,
        borderColor: RULE,
        backgroundColor: "transparent",
        fillerColor: "rgba(255, 201, 60, 0.35)",
        handleStyle: { color: "#fffaf0", borderColor: INK, borderWidth: 2 },
        moveHandleStyle: { color: INK },
        dataBackground: { lineStyle: { color: DIM }, areaStyle: { color: "rgba(27,22,48,0.06)" } },
        selectedDataBackground: { lineStyle: { color: INK }, areaStyle: { color: "rgba(255,201,60,0.2)" } },
        textStyle: { color: INK, fontFamily: FONT, fontSize: 12 },
      },
    ],
    series: [],
  };

  const teams = Object.keys(places);
  for (let i = 0; i < teams.length; i++) {
    const place = places[teams[i]];
    const team_score = [];
    const times = [];
    for (let j = 0; j < place["solves"].length; j++) {
      team_score.push(place["solves"][j].value);
      times.push(dayjs(place["solves"][j].date).toDate());
    }

    const total_scores = cumulativeSum(team_score);
    const scores = times.map((e, k) => [e, total_scores[k]]);
    const isMe = Number(place["id"]) === myId;
    const color = PALETTE[i % PALETTE.length];

    option.legend.data.push(place["name"]);
    option.series.push({
      name: place["name"],
      type: "line",
      step: "end",
      symbol: "circle",
      symbolSize: 9,
      showSymbol: false,
      lineStyle: { width: isMe || i === 0 ? 4 : 2.6, color, cap: "round", join: "round" },
      itemStyle: { color, borderColor: INK, borderWidth: 2 },
      emphasis: { focus: "series", lineStyle: { width: 5 } },
      z: isMe ? 10 : 10 - i,
      data: scores,
    });
  }

  if (optionMerge) {
    option = mergeObjects(option, optionMerge);
  }
  return option;
}
