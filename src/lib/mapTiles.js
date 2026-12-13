// CARTO basemaps require an API key: https://carto.com/basemaps
const cartoKey = process.env.NEXT_PUBLIC_CARTO_KEY;

const cartoUrl = (style) =>
    `https://{s}.basemaps.cartocdn.com/${style}/{z}/{x}/{y}{r}.png?key=${cartoKey}`;

export const tileUrl = (isDarkMode) =>
    cartoUrl(isDarkMode ? 'dark_all' : 'rastertiles/voyager');

export const tileAttribution =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
