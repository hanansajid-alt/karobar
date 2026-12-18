/* Karobar — board, cards and tokens (Pakistan edition). Original names and art. */
var K = window.K || (window.K = {});

K.GROUPS = {
  brown:  { name: 'Brown',      color: '#8a5a3b', house: 50 },
  sky:    { name: 'Sky blue',   color: '#7cc8e8', house: 50 },
  pink:   { name: 'Pink',       color: '#d6519b', house: 100 },
  orange: { name: 'Orange',     color: '#f08a24', house: 100 },
  red:    { name: 'Red',        color: '#d7312d', house: 150 },
  yellow: { name: 'Yellow',     color: '#f3cc2f', house: 150 },
  green:  { name: 'Green',      color: '#1f9a54', house: 200 },
  navy:   { name: 'Navy',       color: '#23408e', house: 200 }
};

// type: start, prop, station, util, tax, qismat, khazana, jail, dhaba, gotojail
K.BOARD = [
  { t: 'start',   name: 'START',           sub: 'Collect Rs 200 as you pass' },
  { t: 'prop', g: 'brown',  name: 'Qissa Khwani',   city: 'Peshawar',   price: 60,  rent: [2, 10, 30, 90, 160, 250] },
  { t: 'khazana', name: 'Khazana' },
  { t: 'prop', g: 'brown',  name: 'Ghanta Ghar',    city: 'Faisalabad', price: 60,  rent: [4, 20, 60, 180, 320, 450] },
  { t: 'tax',     name: 'Income Tax',      amt: 200 },
  { t: 'station', name: 'Lahore Junction', price: 200 },
  { t: 'prop', g: 'sky',    name: 'Farid Gate',     city: 'Bahawalpur', price: 100, rent: [6, 30, 90, 270, 400, 550] },
  { t: 'qismat',  name: 'Qismat' },
  { t: 'prop', g: 'sky',    name: 'Hussain Agahi',  city: 'Multan',     price: 100, rent: [6, 30, 90, 270, 400, 550] },
  { t: 'prop', g: 'sky',    name: 'Shahi Bazaar',   city: 'Hyderabad',  price: 120, rent: [8, 40, 100, 300, 450, 600] },
  { t: 'jail',    name: 'JAIL',            sub: 'Just visiting' },
  { t: 'prop', g: 'pink',   name: 'Jinnah Road',    city: 'Quetta',     price: 140, rent: [10, 50, 150, 450, 625, 750] },
  { t: 'util',    name: 'Bijli Ghar',      price: 150, sub: 'Power company' },
  { t: 'prop', g: 'pink',   name: 'University Rd',  city: 'Peshawar',   price: 140, rent: [10, 50, 150, 450, 625, 750] },
  { t: 'prop', g: 'pink',   name: 'Sialkot Cantt',  city: 'Sialkot',    price: 160, rent: [12, 60, 180, 500, 700, 900] },
  { t: 'station', name: 'Karachi Cantt',   price: 200 },
  { t: 'prop', g: 'orange', name: 'Mall Road',      city: 'Murree',     price: 180, rent: [14, 70, 200, 550, 750, 950] },
  { t: 'khazana', name: 'Khazana' },
  { t: 'prop', g: 'orange', name: 'Karimabad',      city: 'Hunza',      price: 180, rent: [14, 70, 200, 550, 750, 950] },
  { t: 'prop', g: 'orange', name: 'Skardu Bazaar',  city: 'Skardu',     price: 200, rent: [16, 80, 220, 600, 800, 1000] },
  { t: 'dhaba',   name: 'CHAI DHABA',      sub: 'Rest stop' },
  { t: 'prop', g: 'red',    name: 'Anarkali',       city: 'Lahore',     price: 220, rent: [18, 90, 250, 700, 875, 1050] },
  { t: 'qismat',  name: 'Qismat' },
  { t: 'prop', g: 'red',    name: 'Liberty Market', city: 'Lahore',     price: 220, rent: [18, 90, 250, 700, 875, 1050] },
  { t: 'prop', g: 'red',    name: 'MM Alam Road',   city: 'Lahore',     price: 240, rent: [20, 100, 300, 750, 925, 1100] },
  { t: 'station', name: 'Rawalpindi Stn',  price: 200 },
  { t: 'prop', g: 'yellow', name: 'Jinnah Avenue',  city: 'Islamabad',  price: 260, rent: [22, 110, 330, 800, 975, 1150] },
  { t: 'prop', g: 'yellow', name: 'F-7 Markaz',     city: 'Islamabad',  price: 260, rent: [22, 110, 330, 800, 975, 1150] },
  { t: 'util',    name: 'Paani Ghar',      price: 150, sub: 'Water works' },
  { t: 'prop', g: 'yellow', name: 'Blue Area',      city: 'Islamabad',  price: 280, rent: [24, 120, 360, 850, 1025, 1200] },
  { t: 'gotojail', name: 'GO TO JAIL',     sub: 'Straight to jail' },
  { t: 'prop', g: 'green',  name: 'Tariq Road',     city: 'Karachi',    price: 300, rent: [26, 130, 390, 900, 1100, 1275] },
  { t: 'prop', g: 'green',  name: 'Zamzama',        city: 'Karachi',    price: 300, rent: [26, 130, 390, 900, 1100, 1275] },
  { t: 'khazana', name: 'Khazana' },
  { t: 'prop', g: 'green',  name: 'Sea View',       city: 'Karachi',    price: 320, rent: [28, 150, 450, 1000, 1200, 1400] },
  { t: 'station', name: 'Multan Cantt',    price: 200 },
  { t: 'qismat',  name: 'Qismat' },
  { t: 'prop', g: 'navy',   name: 'Gulberg',        city: 'Lahore',     price: 350, rent: [35, 175, 500, 1100, 1300, 1500] },
  { t: 'tax',     name: 'Super Tax',       amt: 100 },
  { t: 'prop', g: 'navy',   name: 'Clifton',        city: 'Karachi',    price: 400, rent: [50, 200, 600, 1400, 1700, 2000] }
];
K.STATION_RENT = [0, 25, 50, 100, 200];
K.JAIL = 10;
K.BAIL = 50;
K.SALARY = 200;
K.HOUSES = 32;
K.HOTELS = 12;

// Group membership lists
K.GROUP_SQ = {};
K.BOARD.forEach(function (s, i) {
  if (s.g) (K.GROUP_SQ[s.g] = K.GROUP_SQ[s.g] || []).push(i);
});
K.OWNABLE = K.BOARD.map(function (s, i) { return /prop|station|util/.test(s.t) ? i : -1; }).filter(function (i) { return i >= 0; });

/* Cards. e = effect:
   go:sq | back:n | near:'station'|'util' | cash:+/-n | each:+/-n (from/to each player)
   jail | free (get out of jail) | repair:[perHouse, perHotel] */
K.CARDS = {
  qismat: [
    { text: 'Advance to START. Collect Rs 200.', e: { go: 0 } },
    { text: 'Take a trip to Liberty Market, Lahore. If you pass START, collect Rs 200.', e: { go: 23 } },
    { text: 'Fly to Clifton, Karachi.', e: { go: 39 } },
    { text: 'Head to Sialkot Cantt. If you pass START, collect Rs 200.', e: { go: 14 } },
    { text: 'Catch the next train! Advance to the nearest station and pay the owner double rent.', e: { near: 'station' } },
    { text: 'Catch the next train! Advance to the nearest station and pay the owner double rent.', e: { near: 'station' } },
    { text: 'Load-shedding inspection: advance to the nearest utility. If owned, pay 10 times your dice roll.', e: { near: 'util' } },
    { text: 'Your mango orchard had a bumper season. Collect Rs 50.', e: { cash: 50 } },
    { text: 'A lawyer friend gets you out of trouble. Keep this card: Get Out of Jail Free.', e: { free: 1 } },
    { text: 'Wrong turn at the roundabout! Go back 3 spaces.', e: { back: 3 } },
    { text: 'Caught without a helmet. Go directly to Jail. Do not pass START.', e: { jail: 1 } },
    { text: 'Monsoon damage! Pay Rs 25 per house and Rs 100 per hotel.', e: { repair: [25, 100] } },
    { text: 'One-way fine on Mall Road. Pay Rs 15.', e: { cash: -15 } },
    { text: 'Ride the express to Lahore Junction. If you pass START, collect Rs 200.', e: { go: 5 } },
    { text: 'You are elected head of the market committee. Pay each player Rs 50.', e: { each: -50 } },
    { text: 'Your shop loan matures. Collect Rs 150.', e: { cash: 150 } }
  ],
  khazana: [
    { text: 'Advance to START. Collect Rs 200.', e: { go: 0 } },
    { text: 'Bank error in your favour. Collect Rs 200.', e: { cash: 200 } },
    { text: 'Doctor\u2019s fee. Pay Rs 50.', e: { cash: -50 } },
    { text: 'You sold your old motorbike. Collect Rs 50.', e: { cash: 50 } },
    { text: 'A cousin vouches for you. Keep this card: Get Out of Jail Free.', e: { free: 1 } },
    { text: 'Kite string tangled on the police station roof. Go directly to Jail.', e: { jail: 1 } },
    { text: 'Eid bonus received. Collect Rs 100.', e: { cash: 100 } },
    { text: 'Tax refund. Collect Rs 20.', e: { cash: 20 } },
    { text: 'It\u2019s your shaadi! Collect Rs 10 salami from each player.', e: { each: 10 } },
    { text: 'Your committee (savings circle) pays out. Collect Rs 100.', e: { cash: 100 } },
    { text: 'Hospital bill. Pay Rs 100.', e: { cash: -100 } },
    { text: 'School fees are due. Pay Rs 50.', e: { cash: -50 } },
    { text: 'Consultancy fee received. Collect Rs 25.', e: { cash: 25 } },
    { text: 'Street repairs in your mohalla. Pay Rs 40 per house and Rs 115 per hotel.', e: { repair: [40, 115] } },
    { text: 'Second prize in the cricket tournament. Collect Rs 10.', e: { cash: 10 } },
    { text: 'You inherit your grandfather\u2019s land. Collect Rs 100.', e: { cash: 100 } }
  ]
};

K.TOKENS = [
  { id: 'rickshaw', name: 'Rickshaw' },
  { id: 'truck',    name: 'Truck' },
  { id: 'bat',      name: 'Cricket bat' },
  { id: 'chai',     name: 'Chai cup' },
  { id: 'camel',    name: 'Camel' },
  { id: 'kite',     name: 'Kite' }
];
K.COLORS = ['#e63946', '#2a9df4', '#2ec27e', '#f5b700', '#9b5de5', '#ff7f11'];
K.COLOR_NAMES = ['Red', 'Blue', 'Green', 'Gold', 'Purple', 'Orange'];

K.MODES = {
  classic:   { name: 'Classic',       desc: 'Last player standing wins.' },
  tycoon:    { name: 'Tycoon',        desc: 'First to hold the target cash wins.', target: 3000, unit: 'Rs' },
  baron:     { name: 'Land Baron',    desc: 'First to own the target number of properties wins.', target: 8, unit: 'properties' },
  architect: { name: 'Architect',     desc: 'First to build the target number of houses (hotel = 5) wins.', target: 10, unit: 'houses' }
};

K.HOUSE_RULES = {
  jackpot:   { name: 'Chai Dhaba jackpot', desc: 'Taxes and fines go into a pot; land on Chai Dhaba to collect it.' },
  doubleGo:  { name: 'Double salary on START', desc: 'Landing exactly on START pays Rs 400.' },
  jailRent:  { name: 'No rent from jail', desc: 'Players in jail cannot collect rent.' },
  noAuction: { name: 'No auctions', desc: 'Declined properties stay with the bank.' },
  evenOff:   { name: 'Build freely', desc: 'Ignore the even-building rule.' },
  bigStart:  { name: 'Rich start', desc: 'Everyone starts with Rs 2500 instead of Rs 1500.' }
};

K.fmt = function (n) { return 'Rs ' + Math.round(n).toLocaleString('en-US'); };
