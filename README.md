# OpenGround

Community infrastructure mapping with CORS accuracy. Built for the **CORS Hackathon 2026**, Track 1 (Students), Problem Statement 3: *Community Mapping Tool*.

Live site: https://openground-cors.vercel.app

Students map the roads, parks and utilities around them: broken streetlights, potholes, water taps, manholes, parks. Every feature records how its position was measured and carries an accuracy figure, drawn on the map as an uncertainty circle at true scale. The accuracy model comes from our own processing of Survey of India CORS data.

## What is in this repository

| Path | What it is |
| --- | --- |
| `src/app/` | Next.js pages: landing page, map (`/map`), accuracy study, how it works, privacy, terms |
| `src/app/api/features/` | API for the shared team map (list, add, update condition, delete) |
| `src/components/Mapper.tsx` | The mapping screen: drawing, location averaging, sync, import and export |
| `src/components/MapView.tsx` | Leaflet map: features, uncertainty circles, CORS stations, map and satellite layers |
| `src/lib/cors.ts` | CORS stations, nearest-station search and the accuracy model |
| `src/lib/corsData.ts` | Station coordinates and study results, generated from the processing outputs |
| `src/lib/sync.ts` | Offline-safe sync between each phone and the shared database |
| `src/lib/io.ts` | GeoJSON and CSV export, RTKLIB `.pos` and GeoJSON import |
| `processing/` | RTKLIB processing scripts, configuration and result files for the accuracy study |

## Run it locally

Requirements: Node.js 22 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without a database the map still works and saves features on the device.

To use the shared map, set `DATABASE_URL` to a Postgres connection string (we use Neon through the Vercel Marketplace). The `features` table is created automatically on first use.

```bash
# .env.local
DATABASE_URL=postgres://...
```

## How the accuracy works

1. **Phone only.** The browser reports an accuracy for each GPS reading. "Use my location" collects readings for 15 seconds, drops outliers, and averages the rest weighted by their reported accuracy.
2. **CORS corrected.** For methods that use a CORS station, accuracy is estimated as `a + b × distance to the nearest station`, with `a` and `b` fitted on our CORS study (see below).
3. **Imported RTKLIB solutions.** A `.pos` file from RTKLIB is split into stops (consecutive epochs within 1 m), each stop is averaged into one point, and its accuracy comes from RTKLIB's own standard deviations.

## The CORS accuracy study

Data: one full day (1 July 2026, day 182) of RINEX 3.04 observations at 30 second intervals from 15 Survey of India CORS stations in Uttarakhand, provided for the hackathon. Receivers are Trimble Alloy, tracking GPS, GLONASS, Galileo, BeiDou, QZSS and NavIC.

Method: Dehradun (DEHD) is the base. Each other station is processed as if it were an unknown point, and the result is compared with its known coordinates. Tools: RTKLIB `rnx2rtkp`.

Run it:

```bash
# needs rtklib (apt install rtklib) and python3 with the hatanaka package
python3 processing/run_test.py <folder with unzipped RINEX> <output folder>
python3 processing/run_improved.py
```

Main findings are on the site's [Accuracy study page](https://openground-cors.vercel.app/accuracy):

- Without correction, positions were off by 3.1 to 3.7 m.
- With improved CORS carrier phase processing (multi-constellation, estimated ionosphere and troposphere), moving-mode positions were within a few centimetres at 37 to 92 km from the base.
- A 24 hour static solution reached 1.6 cm at 37 km.
- Joshimath (JOSH) shows a constant 1.29 m offset from two different base stations, so its recorded coordinates appear to be wrong. It is excluded from the model.

## Data and credits

- CORS data: Survey of India, provided for the CORS Hackathon 2026 by IIT Tirupati Navavishkar I-Hub Foundation. Raw data is not included in this repository.
- GNSS processing: [RTKLIB](https://www.rtklib.com/) by T. Takasu.
- Base maps: [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Satellite imagery: Esri, Maxar, Earthstar Geographics.
- Map library: [Leaflet](https://leafletjs.com/). Framework: [Next.js](https://nextjs.org/). Hosting: Vercel. Database: Neon Postgres.
- Phone raw GNSS logging: Google [GnssLogger](https://play.google.com/store/apps/details?id=com.google.android.apps.location.gps.gnsslogger).
- Parts of the code and documents were written with the help of AI tools (Claude), as declared to the organisers.

## Team

Student team from R M K Engineering College, Tamil Nadu.
