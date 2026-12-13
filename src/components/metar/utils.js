import convert from 'xml-js';

// Builds METAR-like reports from FMI automatic weather station observations.

const MS_TO_KT = 1.943844;

const isValid = (value) => value !== null && !isNaN(value);

// ICAO: 50 m steps below 800 m, 100 m steps below 5 km, 1 km steps below 10 km.
// Values are rounded down to the reporting step.
const getVisibilityString = (visibility) => {
    if (!isValid(visibility)) return '////';
    if (visibility >= 10000) return '9999';
    if (visibility < 50) return '0000';

    let step = 1000;
    if (visibility < 800) step = 50;
    else if (visibility < 5000) step = 100;

    return String(Math.floor(visibility / step) * step).padStart(4, '0');
};

// WMO code table 4680 (present weather from an automatic station) to METAR codes.
// Codes describing past weather or cloud development have no METAR group.
const WAWA_TO_METAR = {
    4: 'HZ',
    5: 'HZ',
    10: 'BR',
    11: 'IC',
    18: 'SQ',
    28: 'BLSN',
    30: 'FG',
    31: 'BCFG',
    32: 'FG',
    33: 'FG',
    34: 'FG',
    35: 'FZFG',
    40: 'UP',
    41: 'UP',
    42: '+UP',
    43: 'RA',
    44: '+RA',
    45: 'SN',
    46: '+SN',
    47: 'FZUP',
    48: '+FZUP',
    50: 'DZ',
    51: '-DZ',
    52: 'DZ',
    53: '+DZ',
    54: '-FZDZ',
    55: 'FZDZ',
    56: '+FZDZ',
    57: '-DZRA',
    58: 'DZRA',
    60: 'RA',
    61: '-RA',
    62: 'RA',
    63: '+RA',
    64: '-FZRA',
    65: 'FZRA',
    66: '+FZRA',
    67: '-RASN',
    68: 'RASN',
    70: 'SN',
    71: '-SN',
    72: 'SN',
    73: '+SN',
    74: '-PL',
    75: 'PL',
    76: '+PL',
    77: 'SG',
    78: 'IC',
    80: 'SHUP',
    81: '-SHRA',
    82: 'SHRA',
    83: '+SHRA',
    84: '+SHRA',
    85: '-SHSN',
    86: 'SHSN',
    87: '+SHSN',
    89: 'SHGR',
    90: 'TS',
    91: 'TS',
    92: 'TSRA',
    93: 'TSGR',
    94: '+TS',
    95: '+TSRA',
    96: '+TSGR',
    99: 'FC',
};

const getWeatherString = (wawa, visibility) => {
    if (!isValid(wawa)) return '//';

    const code = WAWA_TO_METAR[Math.round(wawa)] ?? '';

    // Obscurations have visibility limits: FG below 1000 m, BR and HZ up to 5000 m.
    if (['FG', 'BCFG', 'FZFG'].includes(code) && isValid(visibility)) {
        if (code !== 'BCFG' && visibility >= 1000) {
            return visibility <= 5000 ? 'BR' : '';
        }
    }
    if (['BR', 'HZ'].includes(code) && isValid(visibility)) {
        if (visibility > 5000) return '';
    }

    return code;
};

const M_TO_FT = 3.28084;
const MAX_CLOUD_LAYERS = 3;

// Cloud base in hundreds of feet, rounded down: 100 ft steps up to
// 10 000 ft, 1000 ft steps above.
const getCloudHeightString = (meters) => {
    const feet = meters * M_TO_FT;
    const hundreds =
        feet < 10000 ? Math.floor(feet / 100) : Math.floor(feet / 1000) * 10;
    return String(hundreds).padStart(3, '0');
};

const getCloudAmount = (oktas) => {
    if (oktas <= 2) return 'FEW';
    if (oktas <= 4) return 'SCT';
    if (oktas <= 7) return 'BKN';
    return 'OVC';
};

// Minimum amounts ICAO allows for the 1st, 2nd and 3rd reported layer.
const LAYER_MIN_OKTAS = [1, 3, 5];

// The ceilometer gives the base of up to four layers, but open data has only
// the total cloud cover, not the amount per layer. The highest reported layer
// gets the total amount and the layers below it the smallest amount ICAO
// allows for their position, so lower layer amounts are estimates.
const getCloudString = (totalcloudcover, layerHeights) => {
    const oktas = isValid(totalcloudcover) ? Math.round(totalcloudcover) : null;
    const heights = layerHeights
        .filter(isValid)
        .sort((a, b) => a - b)
        .slice(0, MAX_CLOUD_LAYERS);

    // 9 oktas means the sky is obscured; the ceilometer reports the vertical visibility.
    if (oktas === 9) {
        return heights.length
            ? `VV${getCloudHeightString(heights[0])}`
            : 'VV///';
    }

    if (heights.length === 0) {
        if (oktas === null) return '//////';
        if (oktas === 0) return 'NCD';
        return `${getCloudAmount(oktas)}///`;
    }

    return heights
        .map((height, index) => {
            const isHighest = index === heights.length - 1;
            let amount = '///';
            if (oktas !== null && oktas > 0) {
                amount = getCloudAmount(
                    isHighest ? oktas : Math.min(LAYER_MIN_OKTAS[index], oktas)
                );
            }
            return `${amount}${getCloudHeightString(height)}`;
        })
        .join(' ');
};

const getWindString = (wd, ws, wg) => {
    if (!isValid(ws)) return '/////KT';

    const speedKt = Math.round(ws * MS_TO_KT);
    if (speedKt < 1) return '00000KT';

    let direction = '///';
    if (isValid(wd)) {
        const rounded = Math.round(wd / 10) * 10;
        direction = String(rounded === 0 ? 360 : rounded).padStart(3, '0');
    }

    const gustKt = isValid(wg) ? Math.round(wg * MS_TO_KT) : null;
    const gust =
        gustKt !== null && gustKt - speedKt >= 10
            ? `G${String(gustKt).padStart(2, '0')}`
            : '';

    return `${direction}${String(speedKt).padStart(2, '0')}${gust}KT`;
};

const getTemperatureString = (value) => {
    if (!isValid(value)) return '//';
    const rounded = Math.round(value);
    const prefix = value < 0 && rounded <= 0 ? 'M' : '';
    return `${prefix}${String(Math.abs(rounded)).padStart(2, '0')}`;
};

// QNH is truncated, not rounded. FMI reports sea level pressure, which is
// close to but not exactly the QNH an aerodrome would report.
const getPressureString = (pressure) =>
    isValid(pressure)
        ? `Q${String(Math.floor(pressure)).padStart(4, '0')}`
        : 'Q////';

const getTimeString = (time) => {
    const date = new Date(time);
    const day = String(date.getUTCDate()).padStart(2, '0');
    const hhmm = date.toISOString().slice(11, 16).replace(':', '');
    return `${day}${hhmm}Z`;
};

export const buildMetar = ({
    time,
    visibility,
    pressure,
    totalcloudcover,
    temperature,
    dewpoint,
    wawa,
    ws_10min,
    wg_10min,
    wd_10min,
    ch1_aws,
    ch2_aws,
    ch3_aws,
    ch4_aws,
}) => {
    const layerHeights = [ch1_aws, ch2_aws, ch3_aws, ch4_aws];
    const weather = getWeatherString(wawa, visibility);
    const isCavok =
        isValid(visibility) &&
        visibility >= 10000 &&
        isValid(totalcloudcover) &&
        Math.round(totalcloudcover) === 0 &&
        !layerHeights.some(isValid) &&
        weather === '';

    // CAVOK replaces the visibility, weather and cloud groups.
    const conditions = isCavok
        ? ['CAVOK']
        : [
              getVisibilityString(visibility),
              weather,
              getCloudString(totalcloudcover, layerHeights),
          ];

    const groups = [
        'METAR',
        'EFPR',
        getTimeString(time),
        'AUTO',
        getWindString(wd_10min, ws_10min, wg_10min),
        ...conditions,
        `${getTemperatureString(temperature)}/${getTemperatureString(dewpoint)}`,
        getPressureString(pressure),
    ];

    return `${groups.filter(Boolean).join(' ')}=`;
};

export const getThreeLatestMetarDatas = (xml) =>
    getLatestWeatherDatas(xml).slice(0, 3).map(buildMetar);

const getLatestWeatherDatas = (xml) => {
    const weatherByTime = formatWeatherByTime(xml);

    // Reports are made at 5 minute intervals (00, 05, 10, ...)
    const fiveMinuteIntervals = Object.keys(weatherByTime).filter(
        (time) => new Date(time).getMinutes() % 5 === 0
    );

    // Newest first
    return fiveMinuteIntervals.map((time) => weatherByTime[time]).reverse();
};

const formatWeatherByTime = (xml) => {
    const json = convert.xml2json(xml, {compact: false, spaces: 4});
    const members = JSON.parse(json).elements[0].elements ?? [];

    const weatherItems = members.map((item) => {
        const fields = item.elements[0].elements;
        const text = (name) =>
            fields.find((field) => field.name === name)?.elements?.[0].text;

        // FMI returns numbers as strings, and 'NaN' for missing values.
        const number = parseFloat(text('BsWfs:ParameterValue'));
        return {
            name: text('BsWfs:ParameterName'),
            value: isNaN(number) ? null : number,
            time: text('BsWfs:Time'),
        };
    });

    return weatherItems.reduce((acc, {name, value, time}) => {
        acc[time] ??= {time};
        acc[time][name] = value;
        return acc;
    }, {});
};
