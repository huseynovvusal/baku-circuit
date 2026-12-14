# Faza 1 hesabatı: mühərrik

Tarix: 2026-12-14. Vəziyyət: bitdi. Faza 1 (Qız qalası ətrafı) təsdiqləndi, sonra bütün dövrə, yarış həftəsonu və
yarış qaydaları gəldi. Bugünkü vəziyyət: `release.md`. Aşağıdakı cədvəllər faza 1-in qərarlarıdır, rəqəmlər yenilənib.

## 1. İstiqamət dəyişdi

| Əvvəl                                           | İndi (istifadəçi qərarı)                                       |
| ----------------------------------------------- | -------------------------------------------------------------- |
| Dustline Rally-ni 1:1 port et, ralli oynanılsın | Eyni görünüş və hiss, amma yeni kod, real ölçü, formula maşını |
| Bütün oyun birdən                               | Əvvəl kiçik hissə (Qız qalası), təsdiqdən sonra bütün xəritə   |
| Tək oyunçu                                      | Tək oyunçu, amma kod multiplayer üçün hazır olsun              |

Ralli faylı yalnız istinaddır, repoda yoxdur və olmayacaq.

## 2. Ralli mühərriki nə edir (oxunan kod)

| Hissə      | Necə işləyir                                                                                                      | Bizdə                                        |
| ---------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Görüntü    | Kiçik kanvas, tam ədədlə böyüdülür (nearest)                                                                      | Eyni: `GameView`                             |
| Proyeksiya | Kamera bucağı ilə fırlat, y-i 0.72 sıx, hər voksel qatı 1 px yuxarı                                               | Eyni: `SQUASH = 0.72`                        |
| Modellər   | `Vox` toru, üzlər işıqlanır, qatlar zolaq şəklində saxlanır                                                       | `Vox`, `shadeVox`, `VoxelModel`              |
| Dekor      | Hər bucaq üçün əvvəlcədən yığılır, 1 px tünd kontur, kölgə atlası                                                 | `BakedSprite`                                |
| Maşın      | Hər kadr canlı yığılır, roll/pitch ilə                                                                            | `LiveStack`, `CarLayer`                      |
| Yer        | 128 px hissələr, piksel-piksel prosedur tekstura, izlər yerə basılır                                              | `GroundPlan` + `GroundRenderer`              |
| Kamera     | Qarşıdakı yolun orta istiqamətinə dönür, 0.24 rad ölü zona, 1.25 rad/s, maşın ekranın 70%-də, 0.24 s qabağa baxır | Eyni sabitlər: `FollowCamera`                |
| Fizika     | 120 Hz, irəli/yan sürət, yan tutuş həddi, sürüşmə                                                                 | `CarPhysics` (formula üçün aero tutuş əlavə) |
| Toqquşma   | Maşın boyunca 3 dairə, sıçrayış 0.22                                                                              | `WallCollider` (divar seqmentləri, tor)      |
| Effektlər  | Hissəciklər, qırıntılar, kamera silkələnməsi                                                                      | `src/fx`                                     |

## 3. Bizim fərqlər

| Mövzu          | Ralli                             | Pixel Grand Prix                                                                                                                    | Səbəb                                                      |
| -------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Miqyas         | ~6.5 px/m, maşın 28 px            | 16 px/m (`src/core/units.ts`). Maşın tam detal: 16 voksel/m, 5.6 x 2.0 m = 90 px uzunluq. Dekor və yer: 8 voksel/m, hər voksel 2 px | Real ölçü, formula maşını ensiz olduğu üçün detal lazımdır |
| Görünən məsafə | 468 px hündürlük (~72 m)          | Ekrana görə 42 m (masaüstü), 30 m (alçaq ekran), 50 m (şaquli ekran), `GameView.heightFor`                                          | Formula maşını böyük göstərilir, uzaq görünüş zoom ilə     |
| Binalar        | Voksel modellər                   | OSM izindən qaldırılmış prizma (divar, pəncərə, dam)                                                                                | 1378 bina, hər biri fərqli forma                           |
| Simulyasiya    | Render ilə qarışıq, `Math.random` | Ayrı, deterministik, yalnız `CarInput` qəbul edir, `SimEvent` qaytarır                                                              | Multiplayer                                                |
| Dünya          | Prosedur mərhələ                  | Real Bakı (OSM)                                                                                                                     | Layihənin məqsədi                                          |

## 4. Kod quruluşu

Faza 1-in sonundakı quruluş. Bugünkü tam siyahı `CLAUDE.md`-dədir (Layout).

```
src/core      math, rng, rəng, vahidlər, FixedLoop
src/voxel     Vox, shadeVox, VoxelModel
src/models    maşın və əşya modelləri (kodla qurulur)
src/render    GameView, FollowCamera, GroundRenderer, Scene, BakedSprite, LiveStack, CarLayer, PropLayer, binalar
src/world     Track, TrackWalls, GroundPlan, TrackDressing, PolygonIndex
src/sim       Car, CarPhysics, WallCollider, Simulation (DOM yox, təsadüf yox)
src/drivers   Driver interfeysi, KeyboardDriver
src/ai        SpeedProfile, AutoDriver
src/race      LapTimer
src/fx        hissəciklər, izlər, qəza effektləri
src/game      Game (hər şeyi birləşdirən kök)
src/scenes    game, map, gallery, city, fx
src/ui        HUD, CSS
```

## 5. OOP prinsipləri

| Prinsip                        | Harada                                                                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Tək məsuliyyət                 | Hər sinif bir iş görür: `CarPhysics` yalnız hərəkət, `WallCollider` yalnız divar, `LapTimer` yalnız vaxt                   |
| İnkapsulyasiya                 | Vəziyyət sinfin içində, kənara yalnız lazım olan metodlar (`GroundRenderer.stamp`, `LapTimer.times`)                       |
| Asılılığın tərsinə çevrilməsi  | `Simulation` sürücünü tanımır, yalnız `CarInput` alır. `Game` `Driver` interfeysi ilə işləyir                              |
| Polimorfizm                    | `Driver`: klaviatura, avtopilot, sonra AI və şəbəkə oyunçusu. `SceneLayer`/`SceneItem`: maşın, bina, ağac eyni cür çəkilir |
| Açıq/qapalı                    | Yeni sürücü, yeni model, yeni səhnə qatı mövcud kodu dəyişmədən əlavə olunur                                               |
| Kompozisiya (varislik əvəzinə) | `Game` hissələri yığır, heç bir dərin sinif iyerarxiyası yoxdur                                                            |
| İnterfeys ayrılması            | Kiçik interfeyslər: `Driver` (1 metod), `SceneLayer` (1 metod), `WidthProfile` (funksiya)                                  |
| Sim və render ayrılığı         | Simulyasiya kanvası, saatı, klaviaturanı görmür. Testlər brauzersiz işləyir                                                |

## 6. Multiplayer hazırlığı

- Şəbəkədən keçəcək yeganə şey: hər tik üçün `CarInput {steer, throttle, brake}`.
- Sabit 120 Hz addım, eyni girişlər eyni nəticə verir (test var).
- Effektlər və kamera simulyasiyadan kənardadır, hadisələri (`SimEvent`) oxuyur.
- `Car` yalnız ədədlərdir: kopyalamaq, göndərmək, geri sarımaq olur.

## 7. Risklər

| Risk                                                         | Tədbir                                                                                  |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Formula sürəti (94 m/s) üçün ekran qısadır (~0.9 s qabaq)    | Kamera qabağa baxır. Lazım olsa sürətlə uzaqlaşan zoom, istifadəçi ilə razılaşdırılacaq |
| Hasar yaxın tərəfdə maşını örtür                             | Seyrək tor, maşının şəffaf surəti üstdə çəkilir                                         |
| Trek həndəsəsi dəyişəcək (6003 m, T1-T20)                    | Ayrı agent, testlər yeni rəqəmlərlə                                                     |
| Böyük modellər (Qız qalası ~236 qat) yaddaş və qurulma vaxtı | Ölçülür, bucaq sayı ona görə seçilir                                                    |
