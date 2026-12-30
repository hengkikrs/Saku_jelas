'use client';

import React, { useId, useMemo, useState } from 'react';
import { normalizeDistrict } from '@/lib/finance-utils';
import {
  NO_REGION,
  REGION_MAX,
  cleanRegion,
  districtOfRegion,
  listRegions,
  regionOf,
  type GeoPoint,
} from '@/lib/geo';
import { BLUEPRINT_LIMITS, ONLINE_REGION, type TransactionItem } from '@/lib/types';
import { ownPlaces } from '@/lib/place-search';
import { LocationField } from './LocationField';
import { useStore } from './StoreProvider';
import { Segmented, fieldClass, labelClass } from './ui';

type PlaceData = Pick<TransactionItem, 'district' | 'location' | 'region' | 'lat' | 'lng'>;

export interface PlaceValue {
  online: boolean;
  location: string;
  region: string;
  point: GeoPoint | null;
  /** Isian yang diketik pengguna tidak ditimpa nama dari peta */
  locationTyped: boolean;
  regionTyped: boolean;
}

export function placeFrom(data?: PlaceData): PlaceValue {
  const region = data ? regionOf(data) : '';
  const online = region === ONLINE_REGION;
  return {
    online,
    location: data?.location ?? '',
    region: online || region === NO_REGION ? '' : region,
    point: data?.lat !== undefined && data.lng !== undefined ? { lat: data.lat, lng: data.lng } : null,
    locationTyped: Boolean(data?.location),
    regionTyped: false,
  };
}

/** Wilayah dari alamat yang diketik: nama daerah yang dikenal, atau bagian setelah koma terakhir. */
function guessRegion(location: string): string {
  const known = normalizeDistrict(location);
  if (known === ONLINE_REGION) return '';
  if (known === 'Lainnya' && !location.includes(',')) return '';
  const region = regionOf({ district: known, location });
  return region === NO_REGION ? '' : region;
}

export function placeToTx(place: PlaceValue): PlaceData {
  const location = place.location.trim();
  if (place.online) {
    return { location, district: ONLINE_REGION, region: undefined, lat: undefined, lng: undefined };
  }
  const region = cleanRegion(place.region) || guessRegion(location);
  return {
    location,
    region: region || undefined,
    district: region ? districtOfRegion(region) : 'Lainnya',
    lat: place.point?.lat,
    lng: place.point?.lng,
  };
}

export function PlaceFields({
  value,
  onChange,
  auto = false,
  disabled = false,
}: {
  value: PlaceValue;
  onChange: (update: (prev: PlaceValue) => PlaceValue) => void;
  /** Langsung membaca GPS saat form dibuka */
  auto?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const { transactions } = useStore();
  const [autoGps, setAutoGps] = useState(auto);
  const known = useMemo(
    () => listRegions(transactions).filter((r) => r !== ONLINE_REGION && r !== NO_REGION),
    [transactions]
  );
  const own = useMemo(() => ownPlaces(transactions), [transactions]);
  const patch = (next: Partial<PlaceValue>) => onChange((prev) => ({ ...prev, ...next }));

  return (
    <fieldset disabled={disabled} className="space-y-4">
      <legend className={labelClass}>Tempat transaksi</legend>
      <Segmented
        label="Tempat transaksi"
        value={value.online ? 'online' : 'place'}
        onChange={(next) => {
          setAutoGps(false);
          patch({ online: next === 'online' });
        }}
        className="w-full *:flex-1"
        options={[
          { id: 'place', label: 'Di lokasi', icon: 'pin' },
          { id: 'online', label: 'Online / digital', icon: 'online' },
        ]}
      />

      {value.online ? (
        <div>
          <label htmlFor={`${id}-app`} className={labelClass}>
            Aplikasi atau situs
          </label>
          <input
            id={`${id}-app`}
            type="text"
            maxLength={BLUEPRINT_LIMITS.locationMax}
            value={value.location}
            onChange={(e) => patch({ location: e.target.value, locationTyped: e.target.value.trim() !== '' })}
            placeholder="Misal: Tokopedia"
            className={fieldClass}
          />
        </div>
      ) : (
        <>
          <LocationField
            point={value.point}
            onPointChange={(point) => patch({ point })}
            auto={autoGps}
            name={value.location}
            nameAutomatic={!value.locationTyped}
            own={own}
            onNameChange={(location) => patch({ location, locationTyped: location.trim() !== '' })}
            onNameLeave={() =>
              onChange((prev) =>
                prev.regionTyped || prev.point ? prev : { ...prev, region: guessRegion(prev.location) || prev.region }
              )
            }
            onPlace={(found, chosen) =>
              onChange((prev) =>
                chosen
                  ? { ...prev, location: found.label, region: found.region || prev.region, locationTyped: false, regionTyped: false }
                  : {
                      ...prev,
                      location: prev.locationTyped ? prev.location : found.label,
                      region: prev.regionTyped ? prev.region : found.region || prev.region,
                    }
              )
            }
          />
          <div>
            <label htmlFor={`${id}-wilayah`} className={labelClass}>
              Wilayah
            </label>
            <input
              id={`${id}-wilayah`}
              data-field="region"
              type="text"
              list={`${id}-daftar`}
              maxLength={REGION_MAX}
              value={value.region}
              onChange={(e) => patch({ region: e.target.value, regionTyped: e.target.value.trim() !== '' })}
              placeholder="Terisi dari lokasi"
              className={fieldClass}
            />
            <datalist id={`${id}-daftar`}>
              {known.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </div>
        </>
      )}
    </fieldset>
  );
}
