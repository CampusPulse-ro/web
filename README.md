# Screenshots and logs for #140

Images only and logs; this branch is never merged. Preview alias `race-test` of the Pages project, the stage test account, 390 × 844.

- `1-start-failed-en`: the app's chunk answered with a page (what Pages did during a deploy): the startup watchdog at once.
- `2-start-slow-ro`: the entry never answering: after 15 s, in Romanian.
- `3-page-failed`: Week's chunk failing after start: the message in the page's place, the navigation still there.
- `3-page-recovered`: after Reload.

## The race runs (race-watch: a tab held open, then a new tab every ~8 s; two deploys)

### before
```
16:28:18.333 held tab: drawn build A ctl=y active=y waiting=n installing=n caches=7a4016
16:28:26.407 #1 drawn 489 ms build=A ctl=y active=y waiting=n installing=n caches=7a4016  
16:28:34.501 #2 drawn 563 ms build=A ctl=y active=y waiting=n installing=n caches=7a4016  
16:28:42.584 #3 drawn 516 ms build=A ctl=y active=y waiting=n installing=n caches=7a4016  
16:28:52.179 #4 drawn 513 ms build=A ctl=y active=y waiting=n installing=n caches=7a4016  
16:29:00.265 #5 drawn 468 ms build=A ctl=y active=y waiting=n installing=n caches=7a4016  
16:29:05 deploy beforeB
16:29:08.353 #6 drawn 455 ms build=A ctl=y active=y waiting=n installing=n caches=7a4016  
deployed C:\srv\campuspulse\race\dist-beforeB in 10 s at 18:29:17.412
16:29:17.970 #7 drawn 479 ms build=A ctl=y active=y waiting=n installing=n caches=7a4016  
16:29:26.051 #8 drawn 475 ms build=A ctl=y active=y waiting=n installing=n caches=7a4016  
16:29:34.142 #9 drawn 483 ms build=A ctl=y active=y waiting=y installing=n caches=7a4016,dadd16  
16:29:47.751 #10 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
16:29:59.934 #11 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
16:30:12.160 #12 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
16:30:25.865 #13 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
16:30:38.031 #14 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
16:30:50.281 #15 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
16:31:03.942 #16 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
16:31:16.093 #17 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
16:31:17 deploy beforeC
16:31:28.211 #18 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
deployed C:\srv\campuspulse\race\dist-beforeC in 14 s at 18:31:32.700
16:31:41.952 #19 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module script but
16:31:50.025 #20 drawn 1301 ms build=C ctl=y active=y waiting=y installing=n caches=7a4016,dadd16,787f6f  
16:31:58.106 #21 drawn 449 ms build=C ctl=y active=y waiting=y installing=n caches=7a4016,dadd16,787f6f  
16:31:59.641 before: 21 opens, 10 dead
run-race done
```

### before, again (caches inspected)
```
16:33:24.876 held tab: drawn build A ctl=y active=y waiting=y installing=n caches=787f6f,7a4016
16:33:32.940 #1 drawn 512 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,7a4016  
16:33:41.031 #2 drawn 412 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,7a4016  
16:33:49.156 #3 drawn 669 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,7a4016  
16:33:58.823 #4 drawn 758 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,7a4016  
16:34:06.973 #5 drawn 841 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,7a4016  
16:34:12 deploy beforeB
16:34:15.124 #6 drawn 825 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,7a4016  
deployed C:\srv\campuspulse\race\dist-beforeB in 9 s at 18:34:22.990
16:34:24.721 #7 drawn 452 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,7a4016  
16:34:36.943    where: dadd16 has /assets/index-CmWfzZNu.js as text/html; charset=utf-8 ; now /assets/index-CmWfzZNu.js: 200 text/html; charset=utf-8
16:34:36.943 #8 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module scri
16:34:45.034 #9 drawn 474 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:34:59.007    where: dadd16 has /assets/index-CmWfzZNu.js as text/html; charset=utf-8 ; now /assets/index-CmWfzZNu.js: 200 application/javascript
16:34:59.007 #10 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module scr
16:35:11.139 #11 DEAD build=undefined ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16 | 200 text/html sw /assets/index-CmWfzZNu.js ; console: Failed to load module script: Expected a JavaScript-or-Wasm module scr
16:35:19.218 #12 drawn 418 ms build=B ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:35:28.793 #13 drawn 360 ms build=B ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:35:36.869 #14 drawn 357 ms build=B ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:35:44.952 #15 drawn 396 ms build=B ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:35:54.536 #16 drawn 373 ms build=B ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:36:02.615 #17 drawn 391 ms build=B ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:36:08 deploy beforeC
16:36:10.701 #18 drawn 482 ms build=B ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
deployed C:\srv\campuspulse\race\dist-beforeC in 9 s at 18:36:18.475
16:36:20.318 #19 drawn 663 ms build=B ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:36:28.420 #20 drawn 688 ms build=C ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:36:36.552 #21 drawn 817 ms build=C ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:36:46.201 #22 drawn 726 ms build=C ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:36:54.336 #23 drawn 780 ms build=C ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:37:02.463 #24 drawn 762 ms build=C ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:37:12.062 #25 drawn 509 ms build=C ctl=y active=y waiting=y installing=n caches=787f6f,7a4016,dadd16  
16:37:12.074 before2: 25 opens, 3 dead
run-race done
```

### after: the transition (the old worker in control)
```
16:42:39.169 held tab: drawn build A ctl=y active=y waiting=y installing=n caches=787f6f,3674fc
16:42:47.246 #1 drawn 383 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,3674fc   
16:42:55.340 #2 drawn 402 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,3674fc | console: Access to fetch at 'https://campuspulse-api-stage.thorsp.net/auth/refresh' from origin 'https://race-test.campuspulse-web.pages.dev' has bee ; console: Failed to load resource: net::ERR_FAILED 
16:43:03.438 #3 drawn 504 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,3674fc   
16:43:13.084 #4 drawn 696 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,3674fc   
16:43:21.182 #5 drawn 434 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,3674fc   
16:43:26 deploy fixB
16:43:29.275 #6 drawn 474 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,3674fc   
16:43:38.889 #7 drawn 523 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,3674fc   
deployed C:\srv\campuspulse\race\dist-fixB in 12 s at 18:43:40.251
16:43:46.998 #8 drawn 615 ms build=A ctl=y active=y waiting=y installing=n caches=787f6f,3674fc   
16:44:00.205    where: now /assets/index-DHKuQKW6.js: 200 application/javascript
16:44:00.205 #9 DEAD build=B ctl=n active=n waiting=n installing=n caches= | 404 text/html sw /assets/index-DHKuQKW6.js ; console: Failed to load resource: the server responded with a status of 404 ()  shows: Skip to content Tue 8 Dec SE Tuesday 8 December Today, week 11 of 14 Link your  | watchdog:
16:44:09.901 #10 drawn 816 ms build=B ctl=n active=y waiting=y installing=n caches=   
16:44:18.037 #11 drawn 966 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1   
16:44:26.330 #12 drawn 913 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1   
16:44:35.951 #13 drawn 664 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1   
16:44:44.071 #14 drawn 544 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1   
16:44:52.252 #15 drawn 873 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1   
16:45:01.831 #16 drawn 401 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1   
16:45:09.955 #17 drawn 587 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1   
16:45:10 deploy fixC
16:45:18.039 #18 drawn 500 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1   
deployed C:\srv\campuspulse\race\dist-fixC in 11 s at 18:45:22.795
16:45:27.650 #19 drawn 553 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1   
16:45:35.738 #20 drawn 1019 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128   
16:45:43.820 #21 drawn 439 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128   
16:45:53.422 #22 drawn 453 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128   
16:46:01.517 #23 drawn 450 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128   
16:46:09.608 #24 drawn 429 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128   
16:46:19.234 #25 drawn 535 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128   
16:46:19.250 after1: 25 opens, 1 dead
run-race done
```

### after: this build's worker in control
```
16:47:03.541 held tab: drawn build A ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc
16:47:11.651 #1 drawn 609 ms build=A ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:47:19.879 #2 drawn 821 ms build=A ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:47:27.975 #3 drawn 503 ms build=A ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:47:37.596 #4 drawn 619 ms build=A ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:47:45.718 #5 drawn 772 ms build=A ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:47:47 deploy fixB
16:47:53.864 #6 drawn 776 ms build=A ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
deployed C:\srv\campuspulse\race\dist-fixB in 11 s at 18:48:01.465
16:48:03.526 #7 drawn 834 ms build=A ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:48:11.633 #8 drawn 586 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:48:19.730 #9 drawn 567 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:48:29.395 #10 drawn 660 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:48:37.496 #11 drawn 569 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:48:45.625 #12 drawn 644 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:48:55.245 #13 drawn 545 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:49:03.349 #14 drawn 588 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:49:11.430 #15 drawn 440 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:49:21.044 #16 drawn 499 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:49:29.150 #17 drawn 544 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:49:31 deploy fixC
16:49:37.262 #18 drawn 729 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
deployed C:\srv\campuspulse\race\dist-fixC in 10 s at 18:49:43.495
16:49:46.887 #19 drawn 658 ms build=B ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:49:55.051 #20 drawn 614 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:50:03.177 #21 drawn 679 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:50:12.812 #22 drawn 636 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:50:20.962 #23 drawn 923 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:50:29.076 #24 drawn 600 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:50:38.727 #25 drawn 605 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:50:46.875 #26 drawn 774 ms build=C ctl=y active=y waiting=y installing=n caches=ef55f1,1fa128,3674fc   
16:50:46.898 after2: 26 opens, 0 dead
run-race done
```
