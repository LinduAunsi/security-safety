--
-- PostgreSQL database dump
--

\restrict otatREsqO1dEcLpfh1Jdsa8gWTnE2OusUIjJeUT6CVj2mTlCHG5cBnCrVgGBXei

-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: patrol_logs; Type: TABLE DATA; Schema: public; Owner: postgres
--

INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (1, '2026-12-02', '11:09:18', 'faris', 'CHK-01-GERBANG-UTAMA', 'Gerbang Utama', 'Aman', 'popmi', '-6.383712', '107.170081', 'photos\2026-12-02\110348_582459_CHK-01-GERBANG-UTAMA.jpg', '2026-12-02 11:09:18.256303+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (2, '2026-12-02', '11:09:18', 'faris', 'CHK-01-GERBANG-UTAMA', 'Gerbang Utama', 'Aman', 'ucus', '-6.383703', '107.170081', 'photos\2026-12-02\110719_118892_CHK-01-GERBANG-UTAMA.jpg', '2026-12-02 11:09:18.32116+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (3, '2026-12-02', '11:09:18', 'faris', 'CHK-01-GERBANG-UTAMA', 'Gerbang Utama', 'Aman', 'astor', '-6.383703', '107.170081', 'photos\2026-12-02\110918_177866_CHK-01-GERBANG-UTAMA.jpg', '2026-12-02 11:09:18.491111+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (4, '2026-12-02', '11:23:09', 'faris', 'CHK-01-GERBANG-UTAMA', 'Gerbang Utama', 'Temuan', 'minuman tumpah', '-6.383703', '107.170081', 'photos\2026-12-02\112309_489845_CHK-01-GERBANG-UTAMA.jpg', '2026-12-02 11:23:09.633754+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (5, '2026-12-03', '08:58:02', 'faris', 'CHK-04-AREA-PANEL', 'Area Panel Listrik', 'Aman', 'akur', '-6.383727', '107.170040', 'photos\2026-12-03\085802_433204_CHK-04-AREA-PANEL.jpg', '2026-12-03 08:58:02.598801+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (6, '2026-12-03', '08:58:40', 'igoy', 'CHK-03-GUDANG-BARANG', 'Gudang Barang', 'Temuan', 'makan', '-6.383727', '107.170040', 'photos\2026-12-03\085840_519047_CHK-03-GUDANG-BARANG.jpg', '2026-12-03 08:58:40.568608+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (7, '2026-12-03', '08:59:10', 'igoy', 'CHK-02-POS-TENGAH', 'Pos Tengah', 'Temuan', 'turu', '-6.383727', '107.170040', 'photos\2026-12-03\085910_813478_CHK-02-POS-TENGAH.jpg', '2026-12-03 08:59:10.864573+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (8, '2026-12-03', '08:59:48', 'alek', 'CHK-01-GERBANG-UTAMA', 'Gerbang Utama', 'Aman', 'nugas', '-6.383720', '107.170040', 'photos\2026-12-03\085948_609987_CHK-01-GERBANG-UTAMA.jpg', '2026-12-03 08:59:48.654192+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (9, '2026-12-03', '13:23:52', 'Jumma', 'CHK-01-GERBANG-UTAMA', 'Gerbang Utama', 'Aman', 'Aman terkendali', '-6.383938', '107.169993', 'photos\2026-12-03\132352_055510_CHK-01-GERBANG-UTAMA.jpg', '2026-12-03 13:23:52.246183+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (10, '2026-12-03', '13:42:17', 'alek', 'CHK-DLM-02-MEET-LT2', 'Meet Lt. 2', 'Aman', 'wkwkkw', '-6.383732', '107.170044', 'photos\2026-12-03\134217_162750_CHK-DLM-02-MEET-LT2.jpg', '2026-12-03 13:42:17.316238+07');
INSERT INTO public.patrol_logs (id, tanggal, waktu, petugas, kode_titik, nama_titik, status, catatan, lat, lng, foto_path, created_at) VALUES (11, '2026-12-04', '08:22:56', 'igoy', 'CHK-DLM-01-LOBBY', 'Patroli Area Lobby', 'Aman', 'ngorbol', '-6.383756', '107.170032', 'photos\2026-12-04\082256_769190_CHK-DLM-01-LOBBY.jpg', '2026-12-04 08:22:56.902329+07');


--
-- Name: patrol_logs_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.patrol_logs_id_seq', 11, true);


--
-- PostgreSQL database dump complete
--

\unrestrict otatREsqO1dEcLpfh1Jdsa8gWTnE2OusUIjJeUT6CVj2mTlCHG5cBnCrVgGBXei

