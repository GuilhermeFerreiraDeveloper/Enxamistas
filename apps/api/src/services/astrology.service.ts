import * as Astronomy from 'astronomy-engine';
import tzLookup from 'tz-lookup';
import { AppError } from '../errors/AppError';

const SIGNS = [
  'Áries', 'Touro', 'Gêmeos', 'Câncer', 'Leão', 'Virgem',
  'Libra', 'Escorpião', 'Sagitário', 'Capricórnio', 'Aquário', 'Peixes',
] as const;

const PLANETS: Array<{ key: string; name: string; body: Astronomy.Body }> = [
  { key: 'sun', name: 'Sol', body: Astronomy.Body.Sun },
  { key: 'moon', name: 'Lua', body: Astronomy.Body.Moon },
  { key: 'mercury', name: 'Mercúrio', body: Astronomy.Body.Mercury },
  { key: 'venus', name: 'Vênus', body: Astronomy.Body.Venus },
  { key: 'mars', name: 'Marte', body: Astronomy.Body.Mars },
  { key: 'jupiter', name: 'Júpiter', body: Astronomy.Body.Jupiter },
  { key: 'saturn', name: 'Saturno', body: Astronomy.Body.Saturn },
  { key: 'uranus', name: 'Urano', body: Astronomy.Body.Uranus },
  { key: 'neptune', name: 'Netuno', body: Astronomy.Body.Neptune },
  { key: 'pluto', name: 'Plutão', body: Astronomy.Body.Pluto },
];

interface BirthChartInput {
  dateOfBirth: string;
  birthTime: string | null;
  latitude: number;
  longitude: number;
}

function zodiacIndex(longitude: number) {
  return Math.floor(((longitude % 360) + 360) % 360 / 30);
}

function localTimeToUtc(dateOfBirth: string, time: string, timezone: string): Date {
  const [year, month, day] = dateOfBirth.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  let candidate = targetUtc;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map((part) => [part.type, part.value]));
    const representedAsUtc = Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute)
    );
    const difference = targetUtc - representedAsUtc;
    if (difference === 0) return new Date(candidate);
    candidate += difference;
  }

  throw new AppError('Esse horário local não existe por causa da mudança de fuso. Escolha outro horário.', 400, 'INVALID_BIRTH_TIME');
}

function ascendantLongitude(date: Date, latitude: number, longitude: number) {
  const julianDate = date.getTime() / 86_400_000 + 2_440_587.5;
  const centuries = (julianDate - 2_451_545) / 36_525;
  const siderealDegrees = (
    280.46061837
    + 360.98564736629 * (julianDate - 2_451_545)
    + 0.000387933 * centuries ** 2
    - centuries ** 3 / 38_710_000
    + longitude
  ) % 360;
  const siderealRadians = siderealDegrees * Math.PI / 180;
  const latitudeRadians = latitude * Math.PI / 180;
  const obliquityRadians = (23.439291 - 0.0130042 * centuries) * Math.PI / 180;
  const angle = Math.atan2(
    -Math.cos(siderealRadians),
    Math.sin(obliquityRadians) * Math.tan(latitudeRadians)
      + Math.cos(obliquityRadians) * Math.sin(siderealRadians)
  ) + Math.PI;
  return ((angle * 180 / Math.PI) % 360 + 360) % 360;
}

export class AstrologyService {
  async searchPlaces(query: string) {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.searchParams.set('name', query.trim());
    url.searchParams.set('count', '6');
    url.searchParams.set('language', 'pt');
    url.searchParams.set('format', 'json');

    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    } catch {
      throw new AppError('Não foi possível consultar os locais agora. Tente novamente.', 503, 'GEOCODING_UNAVAILABLE');
    }
    if (!response.ok) {
      throw new AppError('O serviço de busca de locais está indisponível. Tente novamente mais tarde.', 503, 'GEOCODING_UNAVAILABLE');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new AppError('O serviço de busca retornou uma resposta inválida. Tente novamente mais tarde.', 503, 'GEOCODING_UNAVAILABLE');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new AppError('O serviço de busca retornou uma resposta inválida. Tente novamente mais tarde.', 503, 'GEOCODING_UNAVAILABLE');
    }
    const results = (payload as { results?: unknown }).results;
    if (results !== undefined && !Array.isArray(results)) {
      throw new AppError('O serviço de busca retornou uma resposta inválida. Tente novamente mais tarde.', 503, 'GEOCODING_UNAVAILABLE');
    }
    const places: unknown[] = results || [];
    return places.flatMap((candidate) => {
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
      const place = candidate as Record<string, unknown>;
      if (typeof place.name !== 'string'
        || typeof place.latitude !== 'number' || !Number.isFinite(place.latitude)
        || typeof place.longitude !== 'number' || !Number.isFinite(place.longitude)) return [];
      return [{
        name: place.name,
        region: typeof place.admin1 === 'string' ? place.admin1 : null,
        country: typeof place.country === 'string' ? place.country : null,
        latitude: place.latitude,
        longitude: place.longitude,
      }];
    });
  }

  calculateBirthChart(input: BirthChartInput) {
    let timezone: string;
    try {
      timezone = tzLookup(input.latitude, input.longitude);
    } catch {
      throw new AppError('Não foi possível identificar o fuso horário desse local.', 400, 'INVALID_BIRTHPLACE');
    }

    const birthTime = input.birthTime || '12:00';
    const utcDate = localTimeToUtc(input.dateOfBirth, birthTime, timezone);
    const positions = PLANETS.map((planet) => {
      const longitude = planet.key === 'sun'
        ? Astronomy.SunPosition(utcDate).elon
        : Astronomy.EclipticLongitude(planet.body, utcDate);
      const normalizedLongitude = ((longitude % 360) + 360) % 360;
      const signIndex = zodiacIndex(normalizedLongitude);
      return {
        key: planet.key,
        name: planet.name,
        sign: SIGNS[signIndex],
        degree: Number((normalizedLongitude % 30).toFixed(2)),
        house: null as number | null,
      };
    });

    const ascendant = input.birthTime
      ? ascendantLongitude(utcDate, input.latitude, input.longitude)
      : null;
    const ascendantSignIndex = ascendant === null ? null : zodiacIndex(ascendant);
    if (ascendantSignIndex !== null) {
      for (const position of positions) {
        position.house = (zodiacIndex(SIGNS.indexOf(position.sign as typeof SIGNS[number]) * 30) - ascendantSignIndex + 12) % 12 + 1;
      }
    }

    return {
      timezone,
      chart: {
        sunSign: positions.find((position) => position.key === 'sun')!.sign,
        moonSign: positions.find((position) => position.key === 'moon')!.sign,
        risingSign: ascendantSignIndex === null ? null : SIGNS[ascendantSignIndex],
        ascendantDegree: ascendant === null ? null : Number((ascendant % 30).toFixed(2)),
        placements: positions,
        houseSystem: ascendant === null ? null : 'Signos inteiros',
        timeKnown: Boolean(input.birthTime),
      },
    };
  }
}

export const astrologyService = new AstrologyService();
