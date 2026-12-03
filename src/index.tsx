import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import Home from "./pages/home";
import { ErrorPage } from "./components/ErrorPage";
import "./index.css";
import reportWebVitals from "./reportWebVitals";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import Ideas from "./pages/ideas";
import Now from "./pages/now";
import Hindi from "./pages/hindi";
import Words from "./pages/words";
import WordleVisualizerPage from "./pages/wordle-visualizer";
import LetterBoxd from "./pages/letterboxd";
import Pinterest from "./pages/pinterest";
import Valentine from "./pages/valentine";
import MediaStudio from "./pages/media-studio";
import Numerals from "./pages/numerals";
import Photos from "./pages/photos";
import Arabic from "./pages/arabic";

// Loaded on demand so three.js stays out of every other page's bundle.
const LeafTypology = lazy(() => import("./pages/leaf-typology"));
const CitySteps = lazy(() => import("./pages/city-steps"));
const HotAir = lazy(() => import("./pages/hot-air"));
const HotAirBreath = lazy(() => import("./pages/hot-air-breath"));
const Kettle = lazy(() => import("./pages/kettle"));

const router = createBrowserRouter([
  {
    path: "/",
    element: <Home />,
  },
  {
    path: "/ideas",
    element: <Ideas />,
  },
  {
    path: "/now",
    element: <Now />,
  },
  {
    path: "/hindi",
    element: <Hindi />,
  },
  {
    path: "/peculiar-code",
    element: <Words />,
  },
  {
    path: "/wordle",
    element: <WordleVisualizerPage />,
  },
  {
    path: "/letterboxd",
    element: <LetterBoxd />,
  },
  {
    path: "/pinterest",
    element: <Pinterest />,
  },
  {
    path: "/ss",
    element: <Valentine />,
  },
  {
    path: "/mixie",
    element: <MediaStudio />,
  },
  {
    path: "/numerals",
    element: <Numerals />,
  },
  {
    path: "/portfolio",
    element: <Photos />,
  },
  {
    path: "/arabic",
    element: <Arabic />,
  },
  {
    path: "/leaf-typology",
    element: (
      <Suspense fallback={null}>
        <LeafTypology />
      </Suspense>
    ),
  },
  {
    path: "/city-steps",
    element: (
      <Suspense fallback={null}>
        <CitySteps />
      </Suspense>
    ),
  },
  {
    path: "/hot-air",
    element: (
      <Suspense fallback={null}>
        <HotAir />
      </Suspense>
    ),
  },
  {
    path: "/hot-air/breath",
    element: (
      <Suspense fallback={null}>
        <HotAirBreath />
      </Suspense>
    ),
  },
  {
    path: "/kettle",
    element: (
      <Suspense fallback={null}>
        <Kettle />
      </Suspense>
    ),
  },
  {
    path: "*",
    element: <ErrorPage errorNumber={404} />,
  },
]);

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);
root.render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
