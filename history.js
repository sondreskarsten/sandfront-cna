// Historical annotations only. Dates follow the historical campaign independently
// of the current position. The last two pins mark approximate locations in Egypt.
(() => {
  'use strict';
  const report = page => ({
    source: 'Auchinleck’s despatch, p. ' + (308 + page),
    url: 'https://www.ibiblio.org/hyperwar/UN/UK/LondonGazette/38177.pdf#page=' + page
  });
  const raf = {
    source: 'RAF official history, ch. 10',
    url: 'https://www.ibiblio.org/hyperwar/UN/UK/UK-RAF-II/UK-RAF-II-10.html'
  };
  const memorial = id => ({
    source: 'Australian War Memorial',
    url: 'https://www.awm.gov.au/collection/' + id
  });
  const birHakeim = {
    source: 'Ordre de la Libération',
    url: 'https://www.ordredelaliberation.fr/collection/630f119818d4961067e3ba40'
  };

  const events = [
    {
      date:'26 May 1942', turn:1, title:'The hook around Gazala', hex:'F4',
      text:'As night fell, the Afrika Korps headed south. Its tanks would round the far end of the Gazala minefields and turn north behind the British line.',
      ...raf
    },
    {
      date:'10 June 1942', turn:6, title:'Night at Bir Hakeim', hex:'F8',
      text:'After a fortnight under attack, General Kœnig’s Free French brigade broke out under cover of darkness. Some 2,700 fighters escaped.',
      ...birHakeim
    },
    {
      date:'14 June 1942', turn:7, title:'East on the coast road', hex:'F4',
      text:'South African troops and lorries crowded the road out of Gazala. Farther inland the British 50th Division took a separate route towards Egypt.',
      ...raf
    },
    {
      date:'21 June 1942', turn:9, title:'Tobruk falls', hex:'H5',
      text:'General Klopper surrendered the fortress after German tanks cut off the harbour. Isolated detachments fought on.',
      ...report(54)
    },
    {
      date:'28 June 1942', turn:12, title:'Escape from Matruh', hex:'L5',
      text:'Two days after German forces surrounded Mersa Matruh, the garrison broke out overnight. Rommel later set up his headquarters in the town.',
      ...memorial('PL1349')
    },
    {
      date:'1 July 1942', turn:13, title:'The Alamein bottleneck', hex:'M5',
      text:'Axis troops attacked at El Alamein. Here the desert corridor between the Mediterranean and the Qattara Depression narrowed to just 65 kilometres.',
      ...memorial('E84345')
    },
    {
      date:'15 July 1942', turn:17, title:'Ruweisat Ridge', hex:'M6',
      text:'New Zealand and Indian troops seized observation posts overnight. An evening tank counterattack cost them some ground, but Indian troops repelled another assault on 18 July.',
      ...report(57)
    }
  ];
  const units = {
    X1:{
      origin:'German', formation:'15th Panzer Division',
      text:'On 13 June the division attacked two British armoured brigades. Retreating crews had to leave damaged tanks behind.',
      ...report(51)
    },
    X2:{
      origin:'German', formation:'21st Panzer Division',
      text:'In mid-June the division followed a valley towards Sidi Rezegh while German infantry drew attention to El Adem.',
      ...report(52)
    },
    X3:{
      origin:'Italian', formation:'132nd Armoured Division Ariete',
      text:'On 27 May, Ariete’s M13/40 tanks came at Bir Hakeim in two waves. Free French gunners met them at the perimeter.',
      source:'Portail Associations Artillerie',
      url:'https://artillerie.asso.fr/basart/article.php3?id_article=981'
    },
    X4:{
      origin:'German', formation:'90th Light Division',
      text:'Mechanised infantry accompanied the panzers on the night march around Bir Hakeim. By 13 June the division held the landing ground at El Adem.',
      ...raf
    },
    X5:{
      origin:'Italian', formation:'Trieste Motorised Division',
      text:'Trieste cleared gaps through the minefields where two desert tracks crossed them, shortening the supply journey around Bir Hakeim.',
      ...report(48)
    },
    X6:{
      origin:'Italian', formation:'27th Infantry Division Brescia',
      text:'In early July at El Mreir, fire from Brescia’s positions stopped New Zealand troops trying to get behind Ariete.',
      source:'Vincenzo Meleca, Assocarri',
      url:'https://www.assocarri.it/wp-content/uploads/2022/07/ElAlameinPrimaBattaglia_01_27_Luglio1942.pdf#page=5'
    },
    X7:{
      origin:'German', formation:'Artillery detachment (composite)',
      text:'This grouping represents several gun crews. Among the German weapons in North Africa was the 88 mm, an anti-aircraft gun that also engaged tanks.',
      source:'Australian War Memorial',
      url:'https://www.awm.gov.au/visit/exhibitions/striking/weapons/flak'
    },
    B1:{
      origin:'British', formation:'7th Armoured Division',
      text:'German troops overran the division’s headquarters on 27 May. The staff soon resumed work.',
      ...report(47)
    },
    B2:{
      origin:'British', formation:'1st Armoured Division',
      text:'At Knightsbridge the division counterattacked German tanks that had fought their way north. Neither side settled the battle that day.',
      ...report(47)
    },
    B3:{
      origin:'British', formation:'22nd Armoured Brigade',
      text:'Near Sidi Muftah, a second line of anti-tank guns forced the brigade to turn north.',
      ...report(50)
    },
    B4:{
      origin:'British', formation:'7th Motor Brigade',
      text:'After the fighting on 27 May, the brigade regrouped at Bir el Gubi. Roughly 200 of its captured men escaped.',
      ...report(47)
    },
    B5:{
      origin:'South African', formation:'1st South African Division',
      text:'The division guarded the coast road at Gazala. Its sister formation, the 2nd, held part of the Tobruk perimeter.',
      ...report(46)
    },
    B6:{
      origin:'Free French', formation:'1st Free French Brigade',
      text:'Among Kœnig’s defenders at Bir Hakeim was a battalion raised in Bangui. It brought together African soldiers and French officers from Equatorial Africa.',
      ...birHakeim
    },
    B7:{
      origin:'British', formation:'Royal Artillery (composite)',
      text:'These crews represent the field batteries of the desert army. In a 1942 photograph, Major Wilfred Sale caught their 25-pounders and squat Quad tractors out on the sand.',
      source:'National Army Museum',
      url:'https://collection.nam.ac.uk/detail.php?acc=1975-03-63-7-163'
    }
  };
  const places = {
    A4:{
      text:'Benghazi stood on the eastern shore of the Gulf of Sirte. The port changed hands five times in less than two years.',
      ...memorial('PL1314')
    },
    D3:{
      text:'The road wound down a steep escarpment into Derna. A wadi reaching nearly 20 kilometres inland opens onto the sea here.',
      ...memorial('PL1317')
    },
    F4:{
      text:'Some 55 kilometres west of Tobruk, Gazala marked the coastal end of a belt of minefields stretching south to Bir Hakeim.',
      ...raf
    },
    H5:{
      text:'A 50-kilometre chain of concrete posts enclosed the harbour. Inside the perimeter were observation towers, bunkers and underground stores.',
      ...memorial('E84833')
    },
    J5:{
      text:'Thirty kilometres from Egypt, this small Libyan harbour lay behind a crescent of Italian fortifications nearly as long as the distance to the border.',
      ...memorial('E84311')
    },
    L5:{
      text:'This small Egyptian port once marked the end of the railway from Cairo. Wire, minefields and anti-tank barriers surrounded the garrison.',
      ...memorial('PL1349')
    },
    N4:{
      text:'As the front approached El Alamein, the British fleet withdrew from Alexandria. News of its departure fed fears that Egypt might fall.',
      ...raf
    },
    F8:{
      text:'Seventy kilometres inland, some 3,700 Free French troops spent months fortifying this desert outpost under fierce heat.',
      ...birHakeim
    }
  };
  globalThis.CampaignHistory = {events, units, places};
})();
