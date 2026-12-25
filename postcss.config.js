module.exports = {
    plugins: [
        require('./utils/postcss/longhands'),
        require('./utils/postcss/colorMixSupports'),
        require('autoprefixer')({})
    ]
};
