'use client';
// src/components/local-seo-map/geometry.ts
// Karte „Lokale Sichtbarkeit“: Österreich-Umrisse, Projektion auf die SVG-Karte und Formatierung.
import type { LocalSeoLocationData } from '@/lib/dashboard-shared';
import austriaGeoJson from '@/data/austria-bundeslaender.json';
import { latLngToAustriaMapUnits } from '@/lib/austria-map-projection';
import type { GooglePlacePreview } from '../LocalSeoMapWidget';

export function formatNumber(value: number) {
  return new Intl.NumberFormat('de-DE').format(Math.round(value || 0));
}

export function formatPercent(value: number) {
  return `${(value || 0).toFixed(1)} %`;
}

export function getExternalProfileUrl(value?: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function isUsablePlaceId(value?: string | null): value is string {
  const trimmed = value?.trim();
  if (!trimmed) return false;
  if (/^\d+$/.test(trimmed)) return false;
  return trimmed.length >= 10;
}

export function buildPlaceQuery(location: LocalSeoLocationData) {
  return [
    location.name,
    location.postalCode,
    location.city,
    location.country || 'AT',
  ].filter(Boolean).join(' ');
}

export function getOpeningLabel(preview?: GooglePlacePreview | null) {
  if (!preview) return null;
  if (preview.businessStatus === 'CLOSED_PERMANENTLY') return 'Dauerhaft geschlossen';
  if (preview.openNow === true) return 'Geöffnet';
  if (preview.openNow === false) return 'Geschlossen';
  return null;
}

export type GeoPoint = [number, number];

export type GeoRing = GeoPoint[];

export type GeoPolygon = GeoRing[];

export type GeoMultiPolygon = GeoPolygon[];

export type AustriaFeature = {
  id?: string;
  properties?: {
    name?: string;
    longitude?: string;
    latitude?: string;
  };
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: GeoPolygon | GeoMultiPolygon;
  };
};

export const MAP_VIEWBOX = { width: 820, height: 420, padding: 34 };

export const GOOGLE_BLUE = 'var(--dp-chart-1)';

export const austriaFeatures = (austriaGeoJson as unknown as { features: AustriaFeature[] }).features;

export const austriaBounds = (() => {
  const xs: number[] = [];
  const ys: number[] = [];
  const collectPoints = (coordinates: unknown) => {
    if (!Array.isArray(coordinates)) return;
    if (typeof coordinates[0] === 'number' && typeof coordinates[1] === 'number') {
      xs.push(coordinates[0]);
      ys.push(coordinates[1]);
      return;
    }
    coordinates.forEach(collectPoints);
  };

  austriaFeatures.forEach((feature) => collectPoints(feature.geometry.coordinates));

  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
})();

export function mapGeoPoint([x, y]: GeoPoint) {
  const scale = Math.min(
    (MAP_VIEWBOX.width - MAP_VIEWBOX.padding * 2) / (austriaBounds.maxX - austriaBounds.minX),
    (MAP_VIEWBOX.height - MAP_VIEWBOX.padding * 2) / (austriaBounds.maxY - austriaBounds.minY)
  );
  const mapWidth = (austriaBounds.maxX - austriaBounds.minX) * scale;
  const mapHeight = (austriaBounds.maxY - austriaBounds.minY) * scale;
  const offsetX = (MAP_VIEWBOX.width - mapWidth) / 2;
  const offsetY = (MAP_VIEWBOX.height - mapHeight) / 2;

  return {
    x: (x - austriaBounds.minX) * scale + offsetX,
    y: (austriaBounds.maxY - y) * scale + offsetY,
  };
}

export function ringToPath(ring: GeoRing) {
  return ring
    .map((point, index) => {
      const mapped = mapGeoPoint(point);
      return `${index === 0 ? 'M' : 'L'}${mapped.x.toFixed(1)} ${mapped.y.toFixed(1)}`;
    })
    .join(' ')
    .concat(' Z');
}

export function featureToPath(feature: AustriaFeature) {
  if (feature.geometry.type === 'Polygon') {
    return (feature.geometry.coordinates as GeoPolygon).map(ringToPath).join(' ');
  }

  return (feature.geometry.coordinates as GeoMultiPolygon)
    .map((polygon) => polygon.map(ringToPath).join(' '))
    .join(' ');
}

export const AUSTRIA_REGION_PATHS = austriaFeatures.map((feature) => ({
  id: feature.id || feature.properties?.name || 'austria-region',
  name: feature.properties?.name || 'Bundesland',
  path: featureToPath(feature),
}));

export function projectToAustriaSvg(location: LocalSeoLocationData) {
  if (typeof location.mapX === 'number' && typeof location.mapY === 'number') {
    return {
      x: Math.max(0, Math.min(MAP_VIEWBOX.width, (location.mapX / 100) * MAP_VIEWBOX.width)),
      y: Math.max(0, Math.min(MAP_VIEWBOX.height, (location.mapY / 100) * MAP_VIEWBOX.height)),
    };
  }

  const knownCityCoordinates: Record<string, { lat: number; lng: number }> = {
    wien: { lat: 48.2082, lng: 16.3738 },
    vienna: { lat: 48.2082, lng: 16.3738 },
    graz: { lat: 47.0707, lng: 15.4395 },
    leoben: { lat: 47.3817, lng: 15.0972 },
    linz: { lat: 48.3069, lng: 14.2858 },
    salzburg: { lat: 47.8095, lng: 13.0550 },
    innsbruck: { lat: 47.2692, lng: 11.4041 },
    klagenfurt: { lat: 46.6247, lng: 14.3053 },
  };
  const cityKey = (location.city || location.name || '').toLowerCase().trim();
  const fallbackKey = Object.keys(knownCityCoordinates).find((key) => cityKey === key || cityKey.includes(key));
  const fallback = fallbackKey ? knownCityCoordinates[fallbackKey] : undefined;
  const lat = typeof location.lat === 'number' ? location.lat : (fallback?.lat ?? 47.6);
  const lng = typeof location.lng === 'number' ? location.lng : (fallback?.lng ?? 14.2);
  // Gleiche Umrechnung wie die Landesgrenzen: erst in Kartenkoordinaten, dann in die SVG-Fläche
  const { x, y } = mapGeoPoint(latLngToAustriaMapUnits(lat, lng));

  return {
    x: Math.max(0, Math.min(MAP_VIEWBOX.width, x)),
    y: Math.max(0, Math.min(MAP_VIEWBOX.height, y)),
  };
}

export function svgPointToPercent(point: { x: number; y: number }) {
  return {
    mapX: Math.max(0, Math.min(100, (point.x / MAP_VIEWBOX.width) * 100)),
    mapY: Math.max(0, Math.min(100, (point.y / MAP_VIEWBOX.height) * 100)),
  };
}
