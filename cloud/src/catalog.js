// Ready-made drinks for the profiles (profiles.js). Each id is also the name of
// the drink's picture (ui/art/render_drinks.py draws it).
//
// Amounts are adapted from the usual bar specs (IBA list and the like) to what
// the optics can do: multiples of 50 ml, so any pour size works, except lime
// juice and syrup, which need a 25 ml slot. Fizzy mixers are added by hand.

const drink = (friendlyname, garnish, poured, manual = {}) => ({
  friendlyname,
  garnish,
  ingredients: [
    ...Object.entries(poured).map(([name, serving]) => ({name, serving})),
    ...Object.entries(manual).map(([name, serving]) => ({name, serving, manual: true})),
  ],
});

export const DRINKS = {
  cosmopolitan: drink('Cosmopolitan', 'Lime wedge', {vodka: 50, cranberry: 50, limejuice: 25}),
  madras: drink('Madras', 'Orange slice', {vodka: 50, cranberry: 100, orangejuice: 50}),
  gintonic: drink('Gin & Tonic', 'Lime wedge', {gin: 50}, {tonic: 150}),
  french75: drink('French 75', 'Lemon twist', {gin: 50, limejuice: 25, syrup: 25}, {'sparkling wine': 80}),
  mimosa: drink('Mimosa', 'Orange slice', {orangejuice: 100}, {'sparkling wine': 100}),
  gimlet: drink('Gimlet', 'Lime wheel', {gin: 100, limejuice: 25, syrup: 25}),
  tomcollins: drink('Tom Collins', 'Lemon slice and a cherry', {gin: 50, limejuice: 25, syrup: 25}, {'soda water': 100}),
  daiquiri: drink('Daiquiri', 'Lime wheel', {rum: 100, limejuice: 25, syrup: 25}),
  mojito: drink('Mojito', 'Mint leaves and lime', {rum: 50, limejuice: 25, syrup: 25}, {'soda water': 100}),
  cubalibre: drink('Cuba Libre', 'Lime wedge', {rum: 50, limejuice: 25}, {coke: 120}),
  darkstormy: drink('Dark & Stormy', 'Lime wedge', {rum: 50}, {'ginger beer': 120}),
  moscowmule: drink('Moscow Mule', 'Lime wedge and mint', {vodka: 50, limejuice: 25}, {'ginger beer': 120}),
  margarita: drink('Margarita', 'Salt rim and lime', {tequila: 100, limejuice: 25, syrup: 25}),
  paloma: drink('Paloma', 'Grapefruit slice', {tequila: 50, limejuice: 25}, {'grapefruit soda': 120}),
  tequilasunrise: drink('Tequila Sunrise', 'Orange slice and a cherry', {tequila: 50, orangejuice: 100, cranberry: 50}),
  baybreeze: drink('Bay Breeze', 'Pineapple or lime', {vodka: 50, cranberry: 100, pineapplejuice: 50}),
  rumpunch: drink('Rum Punch', 'Orange slice', {rum: 50, pineapplejuice: 50, orangejuice: 50, cranberry: 50}),
  screwdriver: drink('Screwdriver', 'Orange slice', {vodka: 50, orangejuice: 100}),
  capecodder: drink('Cape Codder', 'Lime wedge', {vodka: 50, cranberry: 100}),
  lonkero: drink('Saunalonkero', 'Grapefruit slice', {gin: 50}, {'grapefruit soda': 150}),
  karpalolonkero: drink('Karpalolonkero', 'Lime wedge', {gin: 50, cranberry: 50}, {'grapefruit soda': 100}),
  jallukola: drink('Jallukola', 'Lemon slice', {jaloviina: 50}, {coke: 150}),
  jallujaffa: drink('Jallujaffa', 'Orange slice', {jaloviina: 50}, {'orange soda': 150}),
  vodkabattery: drink('Saunan jälkeinen', 'Lemon slice', {vodka: 50, cranberry: 50}, {lemonade: 100}),
  whiskeyginger: drink('Whiskey Ginger', 'Lime wedge', {whiskey: 50}, {'ginger ale': 120}),
  whiskeysour: drink('Whiskey Sour', 'Lemon slice and a cherry', {whiskey: 100, limejuice: 25, syrup: 25}),
  applewhiskey: drink('Apple Whiskey', 'Apple slice', {whiskey: 50, applejuice: 100}),
  applemule: drink('Apple Mule', 'Lime wedge', {vodka: 50, applejuice: 50, limejuice: 25}, {'ginger beer': 100}),
  virginsunrise: drink('Virgin Sunrise', 'Orange slice and a cherry', {orangejuice: 100, cranberry: 50}),
  tropicalcooler: drink('Tropical Cooler', 'Mint leaves', {pineapplejuice: 100, orangejuice: 50, limejuice: 25}, {'soda water': 50}),
  applefizz: drink('Apple Fizz', 'Apple slice', {applejuice: 100, limejuice: 25, syrup: 25}, {'soda water': 100}),
  cranberryspritz: drink('Cranberry Spritz', 'Lime wedge', {cranberry: 100, limejuice: 25}, {'soda water': 100}),
};

for (const [id, d] of Object.entries(DRINKS)) d.imageUrl = id;
