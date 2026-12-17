// baseUrl "/Contatore" serve solo alla versione web su GitHub Pages.
// Per i bundle nativi (EAS Update) va tolto, altrimenti gli asset
// dell'APK puntano a /Contatore/assets/...: usa `npm run update`.
module.exports = ({ config }) => {
  if (process.env.NATIVE_BUNDLE === '1') {
    const { baseUrl, ...experiments } = config.experiments ?? {};
    return { ...config, experiments };
  }
  return config;
};
