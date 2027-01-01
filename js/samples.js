// 録音素材の目次：[開始秒, 長さ, 基本周波数]。cats.mp3 と nature.mp3 は、Freesound の CC0・CC BY の録音（ESC-50 に収録された版）から切り出して、雑音を減らし音量をそろえたもの
// 声の主（録音された猫）ごとの鳴き声
export const VOICES = {
  A: [[0.1, 0.95, 658], [1.2, 0.88, 668], [2.23, 0.98, 648], [3.36, 0.97, 604]],
  B: [[4.48, 1.02, 580], [5.65, 1.0, 544], [6.8, 0.73, 393]],
  C: [[7.68, 0.9, 554], [8.73, 0.84, 722], [9.72, 0.95, 705], [10.82, 0.8, 683], [11.77, 0.75, 604]],
  D: [[12.67, 0.95, 787], [13.77, 0.92, 773], [14.84, 0.75, 722]],
  E: [[15.74, 0.59, 668], [16.48, 0.7, 678], [17.33, 0.63, 639], [18.11, 0.72, 525]],
  F: [[18.98, 1.17, 544], [20.3, 1.25, 565], [21.7, 0.82, 572], [22.67, 0.97, 580]],
  G: [[23.79, 0.62, 604], [24.56, 1.1, 604], [25.81, 0.72, 544]]
};
export const CALLS = {
  yowl: [[26.68, 2.6], [29.43, 1.7]],
  howl: [[31.28, 4.6], [36.03, 3.7]],
  fight: [[39.88, 3.35]]
};
export const NATURE = {
  sea: [[0.1, 20.1]],
  wave: [[20.35, 2.4], [22.9, 3.8]],
  stream: [[26.85, 5.0]],
  cricket: [[32.0, 5.0], [37.15, 5.0]],
  frog: [[42.3, 5.0]],
  wren: [[47.45, 4.4]],
  tit: [[52.0, 4.25], [56.4, 1.1], [57.65, 1.4]],
  bird: [[59.2, 5.0]],
  crow: [[64.35, 2.1], [66.6, 3.45], [70.2, 2.5], [72.85, 1.75]]
};
// 出典：[題名, 作者, ライセンス, 場所]
export const CREDITS = [
  ["beach_short02.flac", "Aiyumi", "CC BY 3.0", "https://freesound.org/people/Aiyumi/sounds/187710/"],
  ["Carrion Crows.wav", "Benboncan", "CC BY 4.0", "https://freesound.org/people/Benboncan/sounds/96950/"],
  ["Port d'Aula-Oiseaux - 3", "Julien Nicolas", "CC BY 4.0", "https://freesound.org/people/Julien%20Nicolas/sounds/243450/"],
  ["garage cat 01.wav", "Kyster", "CC BY 4.0", "https://freesound.org/people/Kyster/sounds/82274/"],
  ["Crickets_01.wav", "RSilveira_88", "CC BY 4.0", "https://freesound.org/people/RSilveira_88/sounds/216216/"],
  ["Bird_01.wav", "RSilveira_88", "CC BY 4.0", "https://freesound.org/people/RSilveira_88/sounds/216211/"],
  ["20100423.hungry.cats.01.wav", "dobroide", "CC BY 4.0", "https://freesound.org/people/dobroide/sounds/95694/"],
  ["20100423.hungry.cats.02.wav", "dobroide", "CC BY 4.0", "https://freesound.org/people/dobroide/sounds/95695/"],
  ["Wren and other birds.wav", "inchadney", "CC BY 4.0", "https://freesound.org/people/inchadney/sounds/54918/"],
  ["Sea tide Waves At Robin Hoods Bay 24/07/2013", "m.newlove", "CC BY 3.0", "https://freesound.org/people/m.newlove/sounds/195497/"],
  ["070422-cats-sample.wav", "sazman", "CC BY 4.0", "https://freesound.org/people/sazman/sounds/34094/"],
  ["Cat.mp3", "telesik", "CC BY 3.0", "https://freesound.org/people/telesik/sounds/172639/"],
  ["Water 03", "unfa", "CC0", "https://freesound.org/people/unfa/sounds/161500/"],
  ["CFX-20130331-UK-DorsetSeaBeach02.wav", "Carlvus", "CC0", "https://freesound.org/people/Carlvus/sounds/182613/"],
  ["Cat wants something", "Jeanine2012", "CC0", "https://freesound.org/people/Jeanine2012/sounds/149940/"],
  ["catHowling1.wav", "Zabuhailo", "CC0", "https://freesound.org/people/Zabuhailo/sounds/146964/"],
  ["catHowling2.wav", "Zabuhailo", "CC0", "https://freesound.org/people/Zabuhailo/sounds/146965/"],
  ["catAttack.wav", "Zabuhailo", "CC0", "https://freesound.org/people/Zabuhailo/sounds/146972/"],
  ["02 Cat Miauing", "aminut", "CC0", "https://freesound.org/people/aminut/sounds/177614/"],
  ["barrage_of_crickets_chirping.wav", "ianjuby", "CC0", "https://freesound.org/people/ianjuby/sounds/134802/"],
  ["bird chirps.wav", "keweldog", "CC0", "https://freesound.org/people/keweldog/sounds/181132/"],
  ["file0306_pond_frog_bird_3.wav", "maphill", "CC0", "https://freesound.org/people/maphill/sounds/187201/"],
  ["sea waves atmo.wav", "monotraum", "CC0", "https://freesound.org/people/monotraum/sounds/208810/"],
  ["crow.wav", "nigelcoop", "CC0", "https://freesound.org/people/nigelcoop/sounds/75162/"],
  ["crow 1", "pepv", "CC0", "https://freesound.org/people/pepv/sounds/188287/"],
  ["Cat meowing x5", "peridactyloptrix", "CC0", "https://freesound.org/people/peridactyloptrix/sounds/214759/"],
  ["Cat meow", "philsapphire", "CC0", "https://freesound.org/people/philsapphire/sounds/256452/"],
  ["MAD CAT !.wav", "temawas", "CC0", "https://freesound.org/people/temawas/sounds/133047/"],
  ["cat meow II", "tuberatanka", "CC0", "https://freesound.org/people/tuberatanka/sounds/110010/"],
  ["EXT RED SEA.wav", "vhlam", "CC0", "https://freesound.org/people/vhlam/sounds/133863/"]
];
