# Phase 0 hesabatı: repo, tədqiqat, alətlər

Tarix: 2026-12-14. Əhatə: mövcud vəziyyət, tapılan problemlər, texniki seçimlər, Phase 1 planının qaralaması.

## 1. Nə var

| Hissə | Vəziyyət |
|---|---|
| Kod | ~330 sətir TS: `Track` (uzunluq, `pointAt`, istiqamət), `Camera`, debug `mapView`, pan/zoom input |
| Data | `track.json` 1487 nöqtə (4 m addım), `world.json` 1378 bina, 375 ağac, 95 ağac cərgəsi, 109 park, 1188 yol |
| Geo pipeline | 5 Python skripti, işləyir. `render.py` üçün `cairocffi` lazımdır, bu mühitdə yoxdur (qalanları yalnız numpy) |
| Yoxlamalar | typecheck, lint, test (13), build yaşıl |
| Oyun | Yoxdur. Sürmə, fizika, voksel render, vaxt ölçmə, AI hələ yazılmayıb |
| `legacy/` | Boşdur. Dustline Rally HTML faylı olmadan Phase 1 başlaya bilməz |

## 2. Bu fazada edilənlər

| Dəyişiklik | Niyə |
|---|---|
| `npm run shots` (`tools/shots/`) | Playwright + `vite preview`, 2x PNG, `docs/screenshots/<faza>-<ad>.png`. Səhifə xətası varsa skript uğursuz bitir |
| URL kamera parametrləri `?x=&y=&zoom=` | Şəkillər təkrarlana bilən olsun |
| Kamera default olaraq bütün dövrəni çərçivəyə alır | Əvvəl koordinat başlanğıcına baxırdı |
| `world.json`-a `sea` poliqonu | Dəniz çəkilmirdi (yalnız fəvvarə və hovuzlar vardı). Sahil xəttindən qurulur |
| Döngə nişanları ekran sıxlığına görə böyüyür | 2x ekranda oxunmurdu |
| "© OpenStreetMap contributors" yazısı | ODbL tələbi |

## 3. Datada tapılanlar

### 3.1 Döngələr: 16 tapılan, 20 rəsmi

Detektorun nəticəsini xəritə ilə tutuşdurdum. Çatışmayan 4 döngə iki yerdədir.

| Detektor | Məsafə | İstiqamət, bucaq | Rəsmi nömrə (fərziyyə) |
|---|---|---|---|
| 1-4 | 344-1764 m | L98, L88, L85, R88 | T1-T4 (mənbələrlə üst-üstə düşür) |
| 5, 6 | 2092, 2152 m | L72, R70 | T5, T6 |
| 7 | 2540 m | R110 | T7 (Neftçilərdən Əziz Əliyev küçəsinə) |
| 8-11 | 2732-2904 m | L63, L25, R80, L106 | T8-T11 (qala hissəsi) |
| 12 | 3300 m | L39 | T12-T14-dən biri. İstiqlaliyyət qövsündə 3 rəsmi döngə var, detektor 1 görür |
| 13 | 3748 m | L62 | T15 (İstiqlaliyyətdən Niyaziyə) |
| 14 | 4096 m | L85 | T16 (Azneft) |
| 15, 16 | 4540, 4684 m | L37, R38 | T17-T20-dən ikisi. Qalan iki kink 20°-dən zəifdir |

- Nəticə: 16 + 2 (İstiqlaliyyət) + 2 (Neftçilər) = 20. Say uyğun gəlir, yəni xətt düzgün küçələrdən keçir.
- T5-T7 istiqaməti: mənbələr ziddiyyətli idi, həndəsə L, R, R göstərir.
- Qala hissəsi (T8-T10): xətt qala divarının üstündən keçir (`p0-map-castle.png`). Burada OSM `service` yollarına yapışıb, yenidən çəkilməlidir.

### 3.2 Uzunluq: 5944 m, rəsmi 6003 m (-59 m, 1%)

| Səbəb | Təsir |
|---|---|
| `trace.py` 6 dəfə 1-2-1 hamarlama edir, hər 90° döngəni kəsir | Əsas itki |
| bacinger xətti kobuddur (86 nöqtə, ~70 m aralıq), yapışdırma ən yaxın seqmentə gedir, küçə boyunca marşrut qurmur | Qala və Neftçilərdə səhv zolaq |
| Rəsmi rəqəm mərkəz xəttidir | Hədəf mərkəz xətti olmalıdır, yarış xətti yox |

Həll: OSM yollarından qraf qurub bacinger nöqtələri arasında ən qısa yol tapmaq. Nəticə küçənin mərkəz xətti olur. Döngələr sonra radiusla yumrulanır. Yarış xətti ayrıca hesablanır (AI üçün).

### 3.3 Relyef: DEM mənbəyi tapıldı

- Copernicus GLO-30-da Azərbaycan taylı yoxdur (404). SRTM 1" (`elevation-tiles-prod`, AWS) və GLO-90 əlçatandır.
- SRTM-i pist boyunca nümunələdim (100 m hamarlama):

| Yer | Məsafə | SRTM |
|---|---|---|
| Start, T1-T3, Neftçilər | 0-2500 m | -22...-14 m (binaların səs-küyü ilə) |
| T7 | 2540 m | -18 m |
| T8-T11 | 2730-2900 m | -10...-9 m |
| Zirvə (İstiqlaliyyət, T12-T13) | 3300-3500 m | +9...+11 m |
| T15 | 3750 m | +1 m |
| T16 Azneft | 4100 m | -20 m |

- Forma rəsmi təsvirlə üst-üstə düşür: T7-dən yoxuş, zirvə T13 ətrafında, T16-ya kəskin eniş. SRTM fərqi 33 m, rəsmi 26.8 m.
- Plan: formanı SRTM-dən götürmək, düz hissələri hamarlamaq, -24 m və +2.8 m nöqtələrinə miqyaslamaq.

### 3.4 Digər

| Tapıntı | Qeyd |
|---|---|
| Pit-leyn xətti pistin üstünə düşür və T1-dən sonra bitir | OSM-də ayrı zolaqdır, pist xətti ona yapışıb. Phase 3-də pit ayrı zolaq kimi qurulmalıdır |
| `world.json` 513 KB, bundle 600 KB | Sonra `fetch` ilə yüklənməli, bundle-a daxil edilməməlidir |
| `render.py`-də döngə mövqeləri əllə yazılıb (18 ədəd) | Köhnəlib, `track.json`-dan oxumalıdır |
| En datası yoxdur | Phase 2: 12 m, qala hissəsində 7.6 m, keçid hamar |

## 4. Texniki tədqiqat və seçimlər

### 4.1 Sprite-stack render

Prinsip: obyekt üfüqi təbəqələrə kəsilir, hər təbəqə 1 px yuxarı sürüşdürülüb eyni bucaqla çəkilir.

| Variant | Üstünlük | Çatışmazlıq |
|---|---|---|
| A. Hər kadrda hər təbəqəni `drawImage` + rotate | Sadə, istənilən bucaq | Bakıda 1378 bina x 10-60 təbəqə = çox çəkiliş |
| B. Obyekt x bucaq üzrə əvvəlcədən render (keş) | Kadrda 1 çəkiliş | Yaddaş, kamera fırlananda keş böyüyür |
| C. Hibrid: maşınlar A, statik dünya chunk-larla keş, kamera bucağı kvantlanır | Balans | Mürəkkəbdir |

- Tövsiyə: Phase 1-də Dustline necə edirsə elə (dəqiq port). Phase 2-də ölçüb C-yə keçmək.
- Risk: Bakı xəritəsi 3.5 x 3.7 km. 1 voksel = 1 m olsa belə görünən sahədən kənarı kəsmək (culling) və chunk keşi şərtdir.

### 4.2 Maşın fizikası

| Variant | Qeyd |
|---|---|
| Dustline fizikası olduğu kimi | Phase 1 üçün yeganə düzgün seçim (dəqiq port) |
| Velosiped modeli + sürüşmə bucağı + Pacejka əyrisi | Phase 3 formula maşını üçün. Aşağı sürətdə sürüşmə bucağı düsturu qeyri-sabitdir, kinematik rejimə keçid lazımdır |
| Downforce | Tutuş = baza + k * v². Sürətli döngələrdə hiss verir |

- Sabit addım (120 Hz), render interpolyasiya ilə. Fizika təmiz funksiya: `step(state, input, dt) -> state`, test edilə bilir.

### 4.3 AI

- Sürət profili: əyrilikdən `v_max = sqrt(a_lat / k)`, sonra irəli keçid (sürətlənmə həddi) və geri keçid (əyləc həddi). Əyləc nöqtələri özü çıxır.
- İzləmə: pure pursuit, baxış məsafəsi sürətə görə.
- Ötmə: xəttdən yan sürüşmə (lateral offset), qabaqdakı maşına qədər vaxt boşluğu.
- AI oyunçu ilə eyni fizikadan istifadə edir, yalnız input fərqlidir.

### 4.4 Şəkil aləti üçün gələcək əlavələr

- Hərəkət üçün: sabit `dt` ilə addımlayan `?seed=&t=` parametrləri, N kadr, `ffmpeg` ilə GIF və ya kadr zolağı. Phase 1-də əlavə olunacaq.

## 5. Phase 1 planı (qaralama, legacy faylı gələndə dəqiqləşəcək)

| Addım | İş | Yoxlama |
|---|---|---|
| 1 | `legacy/dustline-rally.html` oxu, modulların xəritəsi: loop, input, fizika, səthlər, voksel modellər, stack render, kamera, HUD, səs | Hesabat: hansı funksiya hansı modula gedir |
| 2 | Orijinalı Playwright-da açıb istinad şəkilləri və sabit input ilə trayektoriya yazısı | `docs/screenshots/p1-legacy-*.png`, JSON trayektoriya |
| 3 | Təmiz hissələr: riyaziyyat, fizika, səth, trek generasiyası | Vitest: eyni input, eyni trayektoriya (orijinalla ədədi müqayisə) |
| 4 | Voksel model formatı və stack render | Yan-yana şəkil, piksel fərqi |
| 5 | Kamera, HUD, input, oyun döngəsi | Bir mərhələ başdan sona sürülür |
| 6 | Təmizlik: strict tiplər, modul sərhədləri, README | typecheck, lint, test, build, shots |

Risklər:

| Risk | Azaltma |
|---|---|
| Orijinal `Math.random` və ya kadr sürətindən asılıdır | Seed-li RNG və sabit addım əlavə etmək, orijinalda da eyni seed ilə müqayisə |
| Tək faylda qlobal dəyişənlər qarışıqdır | Əvvəlcə 1:1 köçürmə, sonra addım-addım ayırma, hər addımda trayektoriya testi |
| "Eynilə sürülür" subyektivdir | Ədədi trayektoriya testi + yan-yana GIF |

## 6. Qərar gözləyənlər

1. Dustline Rally HTML faylı (`legacy/dustline-rally.html`).
2. Phase 1 planına OK.
3. Push: bu sessiya yalnız `claude/zealous-ritchie-9al9gn` budağına push edə bilir, `main`-ə yox.

## Mənbələr

- [Sprite stacking, Creative Bloq](https://www.creativebloq.com/3d/video-game-design/this-technique-for-making-2d-pixel-art-look-3d-is-blowing-peoples-minds)
- [Sprite stacking bələdçisi, Medium](https://medium.com/@avsnoopy/beginners-guide-to-sprite-stacking-in-gamemaker-studio-2-and-magica-voxel-part-1-f7a1394569c0)
- [Stacking 2D sprites vs 3D, Defold forum](https://forum.defold.com/t/stacking-2d-sprites-vs-3d/67723)
- [Bicycle model, MathWorks](https://www.mathworks.com/help/vdynblks/ref/bicyclemodel.html)
- [NMPC for autonomous racing (Pacejka), arXiv](https://arxiv.org/pdf/2302.04722)
- [Racing line optimization, patent US7892078](https://patents.google.com/patent/US7892078)
- [Computing a target speed in a virtual racing environment, patent](https://patents.justia.com/patent/20100240430)
- [Trajectory guidance with forward-backward speed profile, arXiv](https://arxiv.org/pdf/2603.05842)
