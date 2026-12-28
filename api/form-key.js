/* Vercel function: gives the visitor form its Web3Forms access key.
   The key is never written in this project, so it never reaches GitHub. It is saved in Vercel:
   Project > Settings > Environment Variables > WEB3FORMS_KEY (redeploy after changing it). */
module.exports = (req, res) => {
    const key = process.env.WEB3FORMS_KEY || '';
    // Vercel keeps the answer for a day, so this rarely has to run
    res.setHeader('Cache-Control', key ? 'public, max-age=3600, s-maxage=86400' : 'no-store');
    res.status(200).json({ key });
};
