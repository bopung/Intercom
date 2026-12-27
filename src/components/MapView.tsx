import { useEffect, useRef } from "react";
import { divIcon, map as createMap, marker, tileLayer, type Map as LeafletMap } from "leaflet";
import type { Coordinates } from "../lib/weather";
import "leaflet/dist/leaflet.css";

export function MapView({ coordinates }: { coordinates: Coordinates }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const center: [number, number] = [coordinates.latitude, coordinates.longitude];
    const map = createMap(container).setView(center, 14);
    mapRef.current = map;
    tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(map);
    marker(center, {
      icon: divIcon({
        className: "rider-map-marker",
        html: "",
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      }),
      keyboard: true,
      title: "Lokasi bersama",
    }).addTo(map);
    const resize = setTimeout(() => map.invalidateSize(), 80);
    return () => {
      clearTimeout(resize);
      map.remove();
      mapRef.current = null;
    };
  }, [coordinates.latitude, coordinates.longitude]);

  return <div ref={containerRef} className="map-view" role="region" aria-label="Peta lokasi bersama" />;
}
