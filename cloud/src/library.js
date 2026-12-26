// A wide list of known drinks for the Recipes list (scripts/add-library.mjs
// puts them in the config). Mostly the IBA cocktails
// (github.com/rasmusab/iba-cocktails) and everyday highballs, fitted to the
// optics: spirits and liqueurs in steps of 25 ml, juices in 50s. What can't
// come out of a bottle (or is fizzy) is added by hand.
//
// name | picture | poured | by hand
const LIST = `
Black Russian|whiskey|vodka 50, coffee liqueur 25|
White Russian|whiskey|vodka 50, coffee liqueur 25|cream 25
Bloody Mary|red_drink|vodka 50, lemonjuice 25|tomato juice 90, worcestershire sauce 1, tabasco 1
Bellini|mimosa||
Kir Royale|cranberryspritz|creme de cassis 25|sparkling wine 100
Kir|french75|creme de cassis 25|white wine 90
Caipirinha|daiquiri|cachaca 50, syrup 25|lime wedges 50
Caipiroska|daiquiri|vodka 50, syrup 25|lime wedges 50
Champagne Cocktail|french75|cognac 25|sparkling wine 90, angostura bitters 2, sugar cube 5
Corpse Reviver No. 2|gimlet|gin 25, triplesec 25, lillet blanc 25, lemonjuice 25|absinthe 1
French Connection|whiskey|cognac 50, amaretto 25|
Godfather|whiskey|whiskey 50, amaretto 25|
Godmother|vodka|vodka 50, amaretto 25|
Golden Dream|mimosa|galliano 25, triplesec 25, orangejuice 50|cream 10
Grasshopper|gimlet|creme de cacao 25, creme de menthe 25|cream 20
Hemingway Special|daiquiri|rum 50, grapefruitjuice 50, maraschino 25, limejuice 25|
Horse's Neck|whiskeyginger|cognac 50|ginger ale 120, angostura bitters 1
Irish Coffee|jallukola|whiskey 50|hot coffee 120, cream 50, sugar 5
Long Island Iced Tea|cubalibre|vodka 25, tequila 25, rum 25, gin 25, triplesec 25, lemonjuice 25, syrup 25|coke 100
Long Beach Iced Tea|capecodder|vodka 25, tequila 25, rum 25, gin 25, triplesec 25, lemonjuice 25, cranberry 100|
Mai Tai|rumpunch|rum 50, triplesec 25, orgeat 25, limejuice 25, syrup 25|
Mint Julep|whiskeysour|whiskey 50, syrup 25|mint sprigs 5
Pina Colada|tropicalcooler|rum 50, pineapplejuice 50|coconut cream 30
Pisco Sour|whiskeysour|pisco 50, lemonjuice 25, syrup 25|egg white 30
Sex on the Beach|tequilasunrise|vodka 50, peach schnapps 25, orangejuice 50, cranberry 50|
Singapore Sling|tequila_sunrise|gin 25, cherry liqueur 25, triplesec 25, benedictine 25, pineapplejuice 100, limejuice 25, grenadine 25|angostura bitters 1
Vesper|vodka|gin 50, vodka 25, lillet blanc 25|
Zombie|rumpunch|rum 100, limejuice 25, falernum 25, grenadine 25|angostura bitters 1, absinthe 1
Barracuda|mimosa|rum 50, galliano 25, pineapplejuice 50, limejuice 25|sparkling wine 50
Bee's Knees|gimlet|gin 50, lemonjuice 25, orangejuice 50, syrup 25|
Bramble|cosmopolitan|gin 50, lemonjuice 25, syrup 25, creme de mure 25|
Canchanchara|daiquiri|aguardiente 50, limejuice 25, syrup 25|water 50
Espresso Martini|jallukola|vodka 50, coffee liqueur 25, syrup 25|espresso 30
Fernandito|cubalibre|fernet 50|coke 150
French Martini|cosmopolitan|vodka 50, raspberry liqueur 25, pineapplejuice 50|
Illegal|margarita|mezcal 25, rum 25, falernum 25, maraschino 25, limejuice 25, syrup 25|
Lemon Drop Martini|gimlet|vodka 25, triplesec 25, lemonjuice 25|
Naked and Famous|margarita|mezcal 25, chartreuse 25, aperol 25, limejuice 25|
New York Sour|whiskeysour|whiskey 50, syrup 25, lemonjuice 25|red wine 15, egg white 20
Old Cuban|french75|rum 50, limejuice 25, syrup 25|mint leaves 5, angostura bitters 1, sparkling wine 60
Paper Plane|cosmopolitan|whiskey 25, amaro 25, aperol 25, lemonjuice 25|
Penicillin|whiskeysour|whiskey 50, lemonjuice 25, syrup 25|fresh ginger 10
Russian Spring Punch|cranberryspritz|vodka 25, lemonjuice 25, creme de cassis 25, syrup 25|sparkling wine 50
Southside|gimlet|gin 50, lemonjuice 25, syrup 25|mint leaves 6
Spicy Fifty|cosmopolitan|vodka 50, elderflower cordial 25, limejuice 25, syrup 25|chili slices 2
Aperol Spritz|jallujaffa|aperol 50|sparkling wine 90, soda water 30
Suffering Bastard|moscowmule|cognac 25, gin 25, limejuice 25|angostura bitters 2, ginger beer 100
Tipperary|whiskey|whiskey 50, sweet vermouth 25, chartreuse 25|angostura bitters 1
Tommy's Margarita|margarita|tequila 50, limejuice 25, syrup 25|
Trinidad Sour|whiskeysour|orgeat 25, lemonjuice 25, whiskey 25|angostura bitters 45
Yellow Bird|mimosa|rum 25, galliano 25, triplesec 25, limejuice 25|
Alexander|whiskey|cognac 25, creme de cacao 25|cream 30
Americano|cranberryspritz|campari 25, sweet vermouth 25|soda water 50
Angel Face|whiskey|gin 25, apricot brandy 25, calvados 25|
Aviation|gimlet|gin 50, maraschino 25, lemonjuice 25, creme de violette 25|
Between the Sheets|gimlet|rum 25, cognac 25, triplesec 25, lemonjuice 25|
Boulevardier|whiskey|whiskey 50, campari 25, sweet vermouth 25|
Brandy Crusta|whiskeysour|cognac 50, maraschino 25, lemonjuice 25, syrup 25|angostura bitters 2
Casino|vodka|gin 50, maraschino 25, lemonjuice 25|orange bitters 2
Clover Club|cosmopolitan|gin 50, raspberry syrup 25, lemonjuice 25|egg white 20
Dry Martini|vodka|gin 50, dry vermouth 25|
Gin Fizz|tomcollins|gin 50, lemonjuice 25, syrup 25|soda water 50
Hanky Panky|whiskey|gin 50, sweet vermouth 50, fernet 25|
John Collins|tomcollins|gin 50, lemonjuice 25, syrup 25|soda water 60
Last Word|gimlet|gin 25, chartreuse 25, maraschino 25, limejuice 25|
Manhattan|whiskey|whiskey 50, sweet vermouth 25|angostura bitters 1
Martinez|whiskey|gin 50, sweet vermouth 50, maraschino 25|orange bitters 2
Mary Pickford|tropicalcooler|rum 50, pineapplejuice 50, maraschino 25, grenadine 25|
Monkey Gland|screwdriver|gin 50, orangejuice 50, grenadine 25|absinthe 15
Negroni|red_drink|gin 25, campari 25, sweet vermouth 25|
Old Fashioned|whiskey|whiskey 50|sugar cube 5, angostura bitters 2, water 10
Paradise|mimosa|gin 25, apricot brandy 25, orangejuice 50|
Planter's Punch|rumpunch|rum 50, limejuice 25, syrup 25|
Porto Flip|jallukola|cognac 25, port wine 50|egg yolk 10
Ramos Fizz|tomcollins|gin 50, limejuice 25, lemonjuice 25, syrup 25|cream 60, egg white 30, soda water 30
Rusty Nail|whiskey|whiskey 50, drambuie 25|
Sazerac|whiskey|cognac 50, absinthe 25|sugar cube 5, peychauds bitters 2
Sidecar|whiskeysour|cognac 50, triplesec 25, lemonjuice 25|
Stinger|whiskey|cognac 50, creme de menthe 25|
Tuxedo|vodka|gin 25, dry vermouth 25, maraschino 25|orange bitters 3
Vieux Carre|whiskey|whiskey 25, cognac 25, sweet vermouth 25, benedictine 25|peychauds bitters 2
White Lady|gimlet|gin 50, triplesec 25, lemonjuice 25|
Sea Breeze|sea_breeze|vodka 50, cranberry 100, grapefruitjuice 50|
Bay Breeze|baybreeze|vodka 50, cranberry 100, pineapplejuice 50|
Woo Woo|red_drink|vodka 50, peach schnapps 25, cranberry 100|
Fuzzy Navel|screwdriver|peach schnapps 50, orangejuice 150|
Harvey Wallbanger|screwdriver|vodka 50, orangejuice 100, galliano 25|
Greyhound|grey_drink|vodka 50, grapefruitjuice 100|
Salty Dog|grey_drink|gin 50, grapefruitjuice 100|salt 1
Blue Lagoon|gin_tonic|vodka 50, blue curacao 25|lemonade 150
Kamikaze|gimlet|vodka 50, triplesec 25, limejuice 25|
Kamikaze shot|vodka|vodka 25, triplesec 25, limejuice 25|
B-52|whiskey|coffee liqueur 25, baileys 25, triplesec 25|
Vodka Sour|whiskeysour|vodka 50, lemonjuice 25, syrup 25|
Amaretto Sour|whiskeysour|amaretto 50, lemonjuice 25, syrup 25|
Tequila Sour|margarita|tequila 50, limejuice 25, syrup 25|
Gin Sour|gimlet|gin 50, lemonjuice 25, syrup 25|
Apple Martini|applemule|vodka 50, applejuice 50, limejuice 25|
Cranberry Margarita|cosmopolitan|tequila 50, triplesec 25, cranberry 50, limejuice 25|
El Presidente|cosmopolitan|rum 50, dry vermouth 25, triplesec 25, grenadine 25|
Hurricane|rumpunch|rum 100, orangejuice 50, pineapplejuice 50, limejuice 25, grenadine 25|
Blue Hawaii|tropicalcooler|rum 25, vodka 25, blue curacao 25, pineapplejuice 100|
Bacardi Cocktail|red_drink|rum 50, limejuice 25, grenadine 25|
Pink Lady|cosmopolitan|gin 50, lemonjuice 25, grenadine 25|egg white 20
Gin Rickey|ginrickey|gin 50, limejuice 25|soda water 100
Vodka Soda|gin_tonic|vodka 50|soda water 150
Vodka Tonic|gin_tonic|vodka 50|tonic 150
Vodka Lemon|moukku|vodka 50|lemonade 150
Vodka Energy|humppaleka|vodka 50|energy drink 150
Gin Lemon|moukku|gin 50|lemonade 150
Rum & Coke|rum_coke|rum 50|coke 150
Whiskey Cola|cubalibre|whiskey 50|coke 150
Whiskey Soda|whiskeyginger|whiskey 50|soda water 100
Cognac Ginger|whiskeyginger|cognac 50|ginger ale 150
Jaffa Vodka|jallujaffa|vodka 50|orange soda 150
Salmiakki Shot|vodka|salmiakki 25, vodka 25|
Salmiakki Collins|tomcollins|salmiakki 50|lemonade 150
Spiced Apple|applewhiskey|rum 50, applejuice 100|
Gin & Apple|applefizz|gin 50, applejuice 100|
Vodka Apple|applefizz|vodka 50, applejuice 100|
Tequila Pineapple|tropicalcooler|tequila 50, pineapplejuice 100|
Malibu Pineapple|tropicalcooler|coconut rum 50, pineapplejuice 150|
Malibu Orange|screwdriver|coconut rum 50, orangejuice 150|
Jallu Apple|applewhiskey|jaloviina 50, applejuice 100|
Cranberry Gin|capecodder|gin 50, cranberry 100|
Rum Cranberry|capecodder|rum 50, cranberry 100|
Madras Gin|madras|gin 50, cranberry 100, orangejuice 50|
`;

const parts = (text, manual) =>
  text
    ? text.split(', ').map((p) => {
        const at = p.lastIndexOf(' ');
        return {name: p.slice(0, at), serving: Number(p.slice(at + 1)), ...(manual ? {manual: true} : {})};
      })
    : [];

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

export const LIBRARY = Object.fromEntries(
  LIST.trim()
    .split('\n')
    .map((line) => line.split('|'))
    .map(([friendlyname, imageUrl, poured, byHand]) => [
      slug(friendlyname),
      {friendlyname, imageUrl, ingredients: [...parts(poured, false), ...parts(byHand, true)]},
    ])
    // A Bellini is all by hand: nothing for James.
    .filter(([, d]) => d.ingredients.some((i) => !i.manual)),
);
