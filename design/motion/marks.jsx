// IGT CTF motion marks, built in EffectCraft from code (archipelago style:
// flat fills, 3px-ink-style outlines, sun / blood / ink only).
//   surveyed: the "captured" badge that pops when you solve a challenge
//   firstblood: the red flag going up over a sun burst on a first blood
// Comp names stay "surveyed" and "firstblood" so the theme's file names hold.
// Build + render: see design/motion/README.md

var SUN = [255 / 255, 201 / 255, 60 / 255];
var INK = [27 / 255, 22 / 255, 48 / 255];
var BLOOD = [255 / 255, 59 / 255, 78 / 255];
var FPS = 30;

function easeOutKeys(prop) {
  // Every key leaves fast and lands soft, the way a hand stamps.
  for (var k = 1; k <= prop.numKeys; k++) {
    try {
      var dims = prop.value instanceof Array ? prop.value.length : 1;
      var easeIn = [], easeOut = [];
      for (var d = 0; d < (prop.propertyValueType === PropertyValueType.TwoD_SPATIAL || prop.propertyValueType === PropertyValueType.ThreeD_SPATIAL ? 1 : dims); d++) {
        easeIn.push(new KeyframeEase(0, 85));
        easeOut.push(new KeyframeEase(0, 20));
      }
      prop.setTemporalEaseAtKey(k, easeIn, easeOut);
    } catch (e) {}
  }
}

function keys(prop, pairs) {
  for (var i = 0; i < pairs.length; i++) prop.setValueAtTime(pairs[i][0], pairs[i][1]);
  easeOutKeys(prop);
}

function group(layer, name) {
  var g = layer.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
  g.name = name;
  return g;
}

function contents(g) {
  return g.property("ADBE Vectors Group");
}

function ellipse(g, size) {
  contents(g).addProperty("ADBE Vector Shape - Ellipse").property("ADBE Vector Ellipse Size").setValue([size, size]);
}

function path(g, pts, closed) {
  var s = new Shape();
  s.vertices = pts;
  s.closed = closed;
  contents(g).addProperty("ADBE Vector Shape - Group").property("ADBE Vector Shape").setValue(s);
}

function stroke(g, color, width, opacity) {
  var st = contents(g).addProperty("ADBE Vector Graphic - Stroke");
  st.property("ADBE Vector Stroke Color").setValue(color);
  st.property("ADBE Vector Stroke Width").setValue(width);
  if (opacity != null) st.property("ADBE Vector Stroke Opacity").setValue(opacity);
  try { st.property("ADBE Vector Stroke Line Cap").setValue(1); } catch (e) {}
  return st;
}

function fill(g, color) {
  var f = contents(g).addProperty("ADBE Vector Graphic - Fill");
  f.property("ADBE Vector Fill Color").setValue(color);
  return f;
}

function trim(g, t0, t1) {
  var tr = contents(g).addProperty("ADBE Vector Filter - Trim");
  keys(tr.property("ADBE Vector Trim End"), [[t0, 0], [t1, 100]]);
  return tr;
}

function gx(g) {
  return g.property("ADBE Vector Transform Group");
}

// ---------- surveyed: the captured badge ----------
(function () {
  var S = 200, C = S / 2;
  var comp = app.project.items.addComp("surveyed", S, S, 1, 1.4, FPS);
  var L = comp.layers.addShape();
  L.name = "badge";
  L.property("ADBE Transform Group").property("ADBE Position").setValue([C, C]);

  // The check draws itself. Made first: in a shape layer the first group
  // sits on top, so it lands over the disc.
  var check = group(L, "check");
  path(check, [[-26, 2], [-8, 21], [28, -18]], false);
  var cs = stroke(check, INK, 12);
  try { cs.property("ADBE Vector Stroke Line Join").setValue(2); } catch (e) {}
  trim(check, 12 / FPS, 21 / FPS);

  // Rays: sun strokes on ink strokes, shooting out once the disc lands.
  for (var i = 0; i < 10; i++) {
    var a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    var ray = group(L, "ray" + i);
    path(ray, [[Math.cos(a) * 64, Math.sin(a) * 64], [Math.cos(a) * 88, Math.sin(a) * 88]], false);
    stroke(ray, SUN, 6);
    stroke(ray, INK, 12);
    trim(ray, 9 / FPS, 17 / FPS);
  }

  // Pulse ring behind the disc: hold at 0 until frame 9, fire on frame 10.
  var pulse = group(L, "pulse");
  ellipse(pulse, 124);
  stroke(pulse, SUN, 5);
  keys(gx(pulse).property("ADBE Vector Scale"), [[10 / FPS, [100, 100]], [26 / FPS, [150, 150]]]);
  keys(gx(pulse).property("ADBE Vector Group Opacity"), [[0, 0], [9 / FPS, 0], [10 / FPS, 90], [26 / FPS, 0]]);

  // The disc pops in with an overshoot.
  var disc = group(L, "disc");
  ellipse(disc, 116);
  stroke(disc, INK, 7);
  fill(disc, SUN);
  keys(gx(disc).property("ADBE Vector Scale"), [[2 / FPS, [0, 0]], [9 / FPS, [120, 120]], [14 / FPS, [100, 100]]]);

})();

// ---------- firstblood: the flag goes up over a sun burst ----------
(function () {
  var S = 200;
  var comp = app.project.items.addComp("firstblood", S, S, 1, 1.6, FPS);
  var L = comp.layers.addShape();
  L.name = "flag";
  L.property("ADBE Transform Group").property("ADBE Position").setValue([0, 0]);
  var baseX = 72, baseY = 178, topY = 30;

  // Flag: swallowtail, unfurls from the pole (same shape as the map flags).
  var flag = group(L, "flag");
  path(flag, [[0, 0], [88, 0], [66, 29], [88, 58], [0, 58]], true);
  var fs = stroke(flag, INK, 6);
  try { fs.property("ADBE Vector Stroke Line Join").setValue(2); } catch (e) {}
  fill(flag, BLOOD);
  var ft = gx(flag);
  ft.property("ADBE Vector Position").setValue([baseX, topY]);
  ft.property("ADBE Vector Anchor").setValue([0, 0]);
  keys(ft.property("ADBE Vector Scale"), [[8 / FPS, [0, 100]], [17 / FPS, [112, 100]], [22 / FPS, [95, 100]], [26 / FPS, [100, 100]]]);
  keys(ft.property("ADBE Vector Skew"), [[8 / FPS, 0], [17 / FPS, -10], [24 / FPS, 4], [30 / FPS, 0]]);

  // Pole: drawn upward.
  var pole = group(L, "pole");
  path(pole, [[baseX, baseY], [baseX, topY - 4]], false);
  stroke(pole, INK, 9);
  trim(pole, 0, 9 / FPS);

  // Ground ring where the pole lands.
  var ground = group(L, "ground");
  contents(ground).addProperty("ADBE Vector Shape - Ellipse").property("ADBE Vector Ellipse Size").setValue([92, 20]);
  stroke(ground, INK, 4);
  gx(ground).property("ADBE Vector Position").setValue([baseX, baseY]);
  keys(gx(ground).property("ADBE Vector Scale"), [[0, [30, 30]], [21 / FPS, [120, 120]]]);
  keys(gx(ground).property("ADBE Vector Group Opacity"), [[0, 100], [14 / FPS, 100], [30 / FPS, 0]]);

  // Sun burst behind everything: a 14-point star that spins into place.
  var burst = group(L, "burst");
  var pts = [];
  for (var i = 0; i < 14; i++) {
    var a = (i / 14) * Math.PI * 2 - Math.PI / 2;
    var r = i % 2 ? 50 : 80;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  path(burst, pts, true);
  var bs = stroke(burst, INK, 5);
  try { bs.property("ADBE Vector Stroke Line Join").setValue(2); } catch (e) {}
  fill(burst, SUN);
  gx(burst).property("ADBE Vector Position").setValue([110, 84]);
  keys(gx(burst).property("ADBE Vector Scale"), [[3 / FPS, [0, 0]], [12 / FPS, [112, 112]], [17 / FPS, [100, 100]]]);
  keys(gx(burst).property("ADBE Vector Rotation"), [[3 / FPS, -40], [17 / FPS, 0]]);
})();

app.project.save(new File(app.project.file ? app.project.file.fsName : "marks.ecproj"));
writeLn("built");
