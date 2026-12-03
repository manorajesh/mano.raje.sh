import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import "../components/hot-air/hot-air.css";
// Sync and Check are kept for the sections commented out below.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import Sync from "../components/hot-air/Sync";
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { Check, Dots, ImgWipe, Rig3, Volume, Windows } from "../components/hot-air/Breath";

// hot air, part two: the warm breath of speech, filmed by three cameras against dot boards in a cold garage
// and rebuilt in 3D. Data from github.com/manorajesh/hotair (the 2 Dec 2026 capture package).

function HotAirBreath() {
  useEffect(() => {
    const title = document.title;
    document.title = "hot air: breath — mano";
    return () => {
      document.title = title;
    };
  }, []);

  return (
    <div className="ha-root">
      <div className="ha-col">
        <Link className="ha-home" to="/hot-air">← hot air</Link>
        <h1>
          hot <span>air</span>
        </h1>
        <p className="ha-sub">The warm air of speech, captured by three cameras and rebuilt in 3D</p>
      </div>

      <figure className="ha-fig">
        <div className="ha-stage" style={{ aspectRatio: "16 / 3" }}>
          <video src="/hotair/breath/grid_hero5.mp4" autoPlay loop muted playsInline style={{ display: "block", width: "100%", height: "100%" }} />
        </div>
        <figcaption>Left, center and right camera. Grey is how far the background moved up or down.</figcaption>
      </figure>

      <div className="ha-col">
        <h2>Seeing breath</h2>
        <p>Breath is about 30 °C, so it bends light far less.</p>
        <p>Instead of a flash and a reflective sheet, each camera films a board of random dots. Warm air in front of the board makes the dots behind it shift.</p>
      </div>
      <figure className="ha-fig ha-fig-narrow">
        <Dots />
        <figcaption>Drag the warm air. The real shift is about 0.05 px, a twentieth of a pixel.</figcaption>
      </figure>
      <div className="ha-col">
        <p>To see shifts that small: long lenses, 4K video, fine dots, and a garage at 5 °C so breath stands out more.</p>
      </div>

      <div className="ha-col">
        <h2>Three cameras</h2>
        <p>The cameras cross at the speaker. Each looks past them at its own board, about a metre behind.</p>
        <p>The center camera has a 210 mm lens, the sides 105 mm. They are 57° and 48° apart.</p>
      </div>
      <figure className="ha-fig">
        <Rig3 />
        <figcaption>The rig as calibrated, in a scan of the garage. Each camera's frame sits where it lands on its board. Drag to look around.</figcaption>
      </figure>

      <div className="ha-col">
        <p>A laptop showing a checkerboard was waved through all three views. The corners fix every camera's position, angle and zoom at once.</p>
        <p>Then the laptop was held flat against each board, which gives each board's position.</p>
      </div>
      <figure className="ha-fig">
        <img src="/hotair/breath/calib.jpg" alt="Checkerboard corners found by each camera" style={{ width: "100%", borderRadius: 6, border: "1px solid rgba(255,255,255,.08)" }} />
        <figcaption>Corners each camera found. They land within 1–3 px of where the fit says they should.</figcaption>
      </figure>

      {/* <div className="ha-col">
        <p>The cameras started at different times. A clap and the speech line them up to a fraction of a frame.</p>
      </div>
      <figure className="ha-fig ha-fig-narrow">
        <Sync file="breath/sync.json" start={{ L: 0.9, R: -0.6 }} />
        <figcaption>Drag the left and right tracks until they match the center.</figcaption>
      </figure> */}

      <div className="ha-col">
        <h2>One camera</h2>
        <p>Every frame is compared with the empty board: the median of 120 frames from just before and just after.</p>
        <p>Optical flow measures how far each dot moved. Then the camera's own shake is removed. The speaker is masked out.</p>
      </div>
      <figure className="ha-fig">
        <ImgWipe a="wipe_camera.jpg" b="wipe_air.jpg" la="camera" lb="air" />
        <figcaption>Drag across. Breath comes off the nose and mouth.</figcaption>
      </figure>
      <div className="ha-col">
        <p>Noise is 0.02–0.04 px. Breath reaches 0.2 px.</p>
        {/* <p>Four takes, about ten minutes. Five 6-second moments were picked where breath shows in all three cameras and the speaker holds still.</p> */}
      </div>
      <figure className="ha-fig">
        <Windows />
        <figcaption>The five moments, center camera.</figcaption>
      </figure>

      <div className="ha-col">
        <h2>Fitting</h2>
        <p>The 3D field starts empty. Over and over, it predicts how far every dot should move in each camera, and corrects itself toward what each camera measured.</p>
      </div>
      {/* <figure className="ha-fig ha-fig-narrow">
        <Check />
        <figcaption>Center camera, moment 1. Top: sideways shift. Bottom: up and down. Match is 1 when the prediction is perfect.</figcaption>
      </figure> */}

      <div className="ha-col">
        <h2>The breath</h2>
      </div>
      <figure className="ha-fig">
        <Volume />
        {/* <figcaption>Drag to turn. The body warms the air around it; raise the threshold to hide that haze. Structure shows where warm air meets cool air. BOS view shows what a camera at this angle would see. Grey is the speaker, carved out of the three cameras' outlines.</figcaption> */}
      </figure>
      <div className="ha-col">
        {/* <p className="ha-note">Three views can't pin down fine wisps, and the field is 6 mm and 12 steps a second, so fast jets blur. The single camera views show more than the 3D.</p> */}
        <p className="ha-note">
          excap · <a href="https://github.com/manorajesh/hotair">code</a>
        </p>
      </div>
    </div>
  );
}

export default HotAirBreath;
