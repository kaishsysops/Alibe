// Ride Along map: draws what the app hands it, nothing more.
//   window.rideAlong.set({ rider, drop })  rider: {lat, lng, heading?, stale?} | null
//                                          drop:  {lat, lng} | null
//   window.rideAlong.recenter()            back to showing the rider and the pin
// It tells the app what happened through the WebView bridge (phone apps) or
// window.rideAlongHost (the website's same-origin iframe):
//   {type: "ready"} once the map has drawn, {type: "error"} if it can't load,
//   {type: "center", lat, lng} when picking a drop pin and the map stops,
//   {type: "moved"} the first time the person pans the map themselves.
// Query: ?theme=dark  ?mode=pick  ?lat=&lng= (start there)  ?pad= (px hidden
// under the app's card at the bottom).
(function () {
  "use strict";
  var q = new URLSearchParams(location.search);
  var dark = q.get("theme") === "dark";
  var picking = q.get("mode") === "pick";
  var pad = Math.max(0, Math.min(600, Number(q.get("pad")) || 0));
  var start = { lat: Number(q.get("lat")), lng: Number(q.get("lng")) };
  // Malé, when there's nothing better to start from.
  if (!isFinite(start.lat) || !isFinite(start.lng) || (!start.lat && !start.lng)) start = { lat: 4.1755, lng: 73.5093 };
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (dark) document.documentElement.classList.add("dark");

  function send(msg) {
    try {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
      else if (typeof window.rideAlongHost === "function") window.rideAlongHost(msg);
    } catch (e) {}
  }

  if (!window.maplibregl) return send({ type: "error" });
  maplibregl.setWorkerUrl("vendor/maplibre-gl-csp-worker.js");

  var map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/" + (dark ? "dark" : "liberty"),
    center: [start.lng, start.lat],
    zoom: picking ? 16.5 : 14.5,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: { compact: true },
    fadeDuration: reduce ? 0 : 200,
  });
  map.touchZoomRotate.disableRotation();

  var padding = { top: 72, bottom: 72 + pad, left: 56, right: 56 };
  var riderEl, riderMarker, dropMarker;
  var riderAt = null; // where the rider marker is drawn now
  var state = { rider: null, drop: null };
  var userMoved = false;
  var loaded = false;
  var errored = false;

  map.on("load", function () {
    loaded = true;
    // Map credit starts folded to its (i) button; a tap opens it.
    var attrib = document.querySelector(".maplibregl-ctrl-attrib");
    if (attrib) attrib.classList.remove("maplibregl-compact-show");
    send({ type: "ready" });
    if (picking) sendCenter();
    else draw(true);
  });
  map.on("error", function (e) {
    // Only a style that never loads is fatal; a missing tile is not.
    if (!loaded && !errored) {
      errored = true;
      send({ type: "error" });
    }
  });
  map.on("dragstart", function () {
    if (!userMoved) {
      userMoved = true;
      send({ type: "moved" });
    }
  });

  // ---- picking a drop pin ---------------------------------------------------
  var pickEl = document.getElementById("pick");
  function sendCenter() {
    var c = map.getCenter();
    send({ type: "center", lat: Math.round(c.lat * 1e6) / 1e6, lng: Math.round(c.lng * 1e6) / 1e6 });
  }
  if (picking) {
    pickEl.hidden = false;
    map.on("movestart", function (e) {
      if (e.originalEvent) pickEl.classList.add("lifted");
    });
    map.on("moveend", function () {
      pickEl.classList.remove("lifted");
      sendCenter();
    });
  }

  // ---- markers --------------------------------------------------------------
  function makeRider() {
    riderEl = document.createElement("div");
    riderEl.className = "rider";
    riderEl.setAttribute("aria-label", "Seller's location");
    riderEl.innerHTML = '<div class="rider-cone"></div><div class="rider-ring"></div><div class="rider-dot"></div>';
    riderMarker = new maplibregl.Marker({ element: riderEl, anchor: "center" });
  }
  function makeDrop() {
    var el = document.createElement("div");
    el.className = "drop";
    el.setAttribute("aria-label", "Drop point");
    var ink = dark ? "#f4f4f2" : "#1c1c1f";
    var hole = dark ? "#1c1c1f" : "#ffffff";
    el.innerHTML =
      '<svg width="30" height="40" viewBox="0 0 30 40"><path d="M15 39C15 39 28 24.6 28 14.5A13 13 0 0 0 2 14.5C2 24.6 15 39 15 39Z" fill="' +
      ink +
      '"/><circle cx="15" cy="14.5" r="5" fill="' +
      hole +
      '"/></svg>';
    dropMarker = new maplibregl.Marker({ element: el, anchor: "bottom" });
  }

  // Moves the rider marker smoothly to its new position (about a second,
  // easing out), so updates every few seconds read as movement, not jumps.
  var anim = null;
  function moveRider(to) {
    if (!riderAt || reduce) {
      riderAt = { lat: to.lat, lng: to.lng };
      riderMarker.setLngLat([to.lng, to.lat]);
      return;
    }
    var from = { lat: riderAt.lat, lng: riderAt.lng };
    var t0 = performance.now();
    var dur = 900;
    if (anim) cancelAnimationFrame(anim);
    function step(now) {
      var k = Math.min(1, (now - t0) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      riderAt = { lat: from.lat + (to.lat - from.lat) * e, lng: from.lng + (to.lng - from.lng) * e };
      riderMarker.setLngLat([riderAt.lng, riderAt.lat]);
      if (k < 1) anim = requestAnimationFrame(step);
    }
    anim = requestAnimationFrame(step);
  }

  // Keeps the rider and the drop pin in view, until the person moves the map.
  function frame(first) {
    if (userMoved && !first) return;
    var pts = [];
    if (state.rider) pts.push([state.rider.lng, state.rider.lat]);
    if (state.drop) pts.push([state.drop.lng, state.drop.lat]);
    if (!pts.length) return;
    var opts = { padding: padding, maxZoom: 16.5, duration: first || reduce ? 0 : 800 };
    if (pts.length === 1) map.easeTo({ center: pts[0], zoom: Math.max(map.getZoom(), 15), padding: padding, duration: opts.duration });
    else map.fitBounds(new maplibregl.LngLatBounds(pts[0], pts[0]).extend(pts[1]), opts);
  }

  function draw(first) {
    if (!loaded || picking) return;
    var r = state.rider;
    if (r) {
      if (!riderMarker) makeRider();
      riderEl.classList.toggle("live", !r.stale);
      riderEl.classList.toggle("stale", !!r.stale);
      var hasHeading = typeof r.heading === "number" && r.heading >= 0;
      riderEl.classList.toggle("has-heading", hasHeading);
      if (hasHeading) riderEl.style.setProperty("--heading", r.heading + "deg");
      moveRider(r);
      if (!riderMarker._map) riderMarker.addTo(map);
    } else if (riderMarker) {
      riderMarker.remove();
      riderAt = null;
    }
    var d = state.drop;
    if (d) {
      if (!dropMarker) makeDrop();
      dropMarker.setLngLat([d.lng, d.lat]);
      if (!dropMarker._map) dropMarker.addTo(map);
    } else if (dropMarker) dropMarker.remove();
    frame(first);
  }

  function num(v) {
    return typeof v === "number" && isFinite(v);
  }
  function point(p) {
    return p && num(p.lat) && num(p.lng) ? p : null;
  }

  window.rideAlong = {
    set: function (next) {
      next = next || {};
      var firstRider = !state.rider && !!point(next.rider);
      state = { rider: point(next.rider), drop: point(next.drop) };
      draw(firstRider);
    },
    recenter: function () {
      userMoved = false;
      frame(false);
    },
  };
})();
