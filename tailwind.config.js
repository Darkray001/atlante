/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html','./src/**/*.{ts,tsx}'],
  theme: { extend: {
    colors: { canvas:'#FAF9F6', card:'#FFFFFF', ink:'#1F1E1B', hairline:'#EAE6DF',
      dcanvas:'#141413', dcard:'#1C1C1A', dink:'#ECEAE4', dborder:'#2C2B28' },
    fontFamily: { sans:['Inter','system-ui','sans-serif'], serif:['Newsreader','Lora','Georgia','serif'], mono:['ui-monospace','SFMono-Regular','Menlo','monospace'] },
  }},
  plugins: [],
};
