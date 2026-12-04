// Dynamic config layered over app.json.
// APP_VARIANT=development builds "LSH Dev" (com.lsh.databank.dev) so the dev client
// installs next to the release app instead of clashing with its signature/data.
const IS_DEV = process.env.APP_VARIANT === 'development';

module.exports = ({ config }) => {
  if (!IS_DEV) return config;
  return {
    ...config,
    name: 'LSH Dev',
    scheme: 'lshdev',
    android: { ...config.android, package: 'com.lsh.databank.dev' },
  };
};
