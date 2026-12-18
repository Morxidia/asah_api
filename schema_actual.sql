--
-- PostgreSQL database dump
--

\restrict Y284sW76llThcJESalDotbMtyVhi4vft7cQTGAVy2PY6m10esfQxo2zSRQtRfhS

-- Dumped from database version 14.25 (Ubuntu 14.25-0ubuntu0.22.04.2)
-- Dumped by pg_dump version 14.25 (Ubuntu 14.25-0ubuntu0.22.04.2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: Kategori; Type: TYPE; Schema: public; Owner: sultaf_prod_app
--

CREATE TYPE public."Kategori" AS ENUM (
    'PENTING',
    'ON_DEMAND'
);


ALTER TYPE public."Kategori" OWNER TO sultaf_prod_app;

--
-- Name: Ketahanan; Type: TYPE; Schema: public; Owner: sultaf_prod_app
--

CREATE TYPE public."Ketahanan" AS ENUM (
    'AWET',
    'SEGAR'
);


ALTER TYPE public."Ketahanan" OWNER TO sultaf_prod_app;

--
-- Name: MoveType; Type: TYPE; Schema: public; Owner: sultaf_prod_app
--

CREATE TYPE public."MoveType" AS ENUM (
    'IN',
    'OUT',
    'RETURN',
    'WASTE',
    'ADJUST'
);


ALTER TYPE public."MoveType" OWNER TO sultaf_prod_app;

--
-- Name: PengambilanStatus; Type: TYPE; Schema: public; Owner: sultaf_prod_app
--

CREATE TYPE public."PengambilanStatus" AS ENUM (
    'OPEN',
    'CLOSED'
);


ALTER TYPE public."PengambilanStatus" OWNER TO sultaf_prod_app;

--
-- Name: PesananStatus; Type: TYPE; Schema: public; Owner: sultaf_prod_app
--

CREATE TYPE public."PesananStatus" AS ENUM (
    'MENUNGGU',
    'SELESAI',
    'DRAFT',
    'DIBATALKAN'
);


ALTER TYPE public."PesananStatus" OWNER TO sultaf_prod_app;

--
-- Name: Role; Type: TYPE; Schema: public; Owner: sultaf_prod_app
--

CREATE TYPE public."Role" AS ENUM (
    'KOKI',
    'LOGISTIK',
    'MANAJEMEN'
);


ALTER TYPE public."Role" OWNER TO sultaf_prod_app;

--
-- Name: SisaStatus; Type: TYPE; Schema: public; Owner: sultaf_prod_app
--

CREATE TYPE public."SisaStatus" AS ENUM (
    'AKTIF',
    'HABIS',
    'TERLAMBAT',
    'WASTE',
    'DIPERPANJANG'
);


ALTER TYPE public."SisaStatus" OWNER TO sultaf_prod_app;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: BahanBaku; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."BahanBaku" (
    id integer NOT NULL,
    nama text NOT NULL,
    jenis text NOT NULL,
    kategori public."Kategori" DEFAULT 'PENTING'::public."Kategori" NOT NULL,
    ketahanan public."Ketahanan" DEFAULT 'AWET'::public."Ketahanan" NOT NULL,
    satuan text NOT NULL,
    "stokMinimum" numeric(12,3) DEFAULT 0 NOT NULL,
    "stokTotal" numeric(12,3) DEFAULT 0 NOT NULL,
    "maksHariSisa" integer,
    "rawanOpname" boolean DEFAULT false NOT NULL,
    aktif boolean DEFAULT true NOT NULL
);


ALTER TABLE public."BahanBaku" OWNER TO sultaf_prod_app;

--
-- Name: BahanBaku_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."BahanBaku_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."BahanBaku_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: BahanBaku_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."BahanBaku_id_seq" OWNED BY public."BahanBaku".id;


--
-- Name: BahanToko; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."BahanToko" (
    id integer NOT NULL,
    "bahanId" integer NOT NULL,
    "tokoId" integer NOT NULL
);


ALTER TABLE public."BahanToko" OWNER TO sultaf_prod_app;

--
-- Name: BahanToko_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."BahanToko_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."BahanToko_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: BahanToko_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."BahanToko_id_seq" OWNED BY public."BahanToko".id;


--
-- Name: ChatCart; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."ChatCart" (
    id integer NOT NULL,
    "userId" integer NOT NULL,
    "conversationId" character varying(80) NOT NULL,
    version integer DEFAULT 0 NOT NULL,
    "telegramTicket" text,
    "telegramCode" text,
    "telegramExpiresAt" timestamp(3) without time zone
);


ALTER TABLE public."ChatCart" OWNER TO sultaf_prod_app;

--
-- Name: ChatCartItem; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."ChatCartItem" (
    id integer NOT NULL,
    "cartId" integer NOT NULL,
    "materialId" integer,
    "materialName" character varying(150) NOT NULL,
    quantity numeric(12,3) NOT NULL,
    unit character varying(40) NOT NULL,
    "supplierId" integer,
    "supplierName" character varying(150),
    "supplierPublic" boolean DEFAULT false NOT NULL
);


ALTER TABLE public."ChatCartItem" OWNER TO sultaf_prod_app;

--
-- Name: ChatCartItem_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."ChatCartItem_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."ChatCartItem_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: ChatCartItem_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."ChatCartItem_id_seq" OWNED BY public."ChatCartItem".id;


--
-- Name: ChatCart_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."ChatCart_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."ChatCart_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: ChatCart_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."ChatCart_id_seq" OWNED BY public."ChatCart".id;


--
-- Name: ChatPurchaseRequest; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."ChatPurchaseRequest" (
    id integer NOT NULL,
    "userId" integer NOT NULL,
    "conversationId" character varying(80) NOT NULL,
    "cartVersion" integer NOT NULL,
    snapshot jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    "reviewedBy" integer,
    "reviewedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."ChatPurchaseRequest" OWNER TO sultaf_prod_app;

--
-- Name: ChatPurchaseRequest_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."ChatPurchaseRequest_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."ChatPurchaseRequest_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: ChatPurchaseRequest_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."ChatPurchaseRequest_id_seq" OWNED BY public."ChatPurchaseRequest".id;


--
-- Name: ChecklistItem; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."ChecklistItem" (
    id integer NOT NULL,
    teks text NOT NULL,
    selesai boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."ChecklistItem" OWNER TO sultaf_prod_app;

--
-- Name: ChecklistItem_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."ChecklistItem_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."ChecklistItem_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: ChecklistItem_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."ChecklistItem_id_seq" OWNED BY public."ChecklistItem".id;


--
-- Name: NotifikasiLog; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."NotifikasiLog" (
    id integer NOT NULL,
    "bahanId" integer,
    jenis text NOT NULL,
    kunci text NOT NULL,
    pesan text NOT NULL,
    "dikirimAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."NotifikasiLog" OWNER TO sultaf_prod_app;

--
-- Name: NotifikasiLog_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."NotifikasiLog_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."NotifikasiLog_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: NotifikasiLog_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."NotifikasiLog_id_seq" OWNED BY public."NotifikasiLog".id;


--
-- Name: Opname; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."Opname" (
    id integer NOT NULL,
    "bahanId" integer NOT NULL,
    "userId" integer NOT NULL,
    tanggal timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "jumlahFisik" numeric(12,3) NOT NULL,
    "jumlahSistem" numeric(12,3) NOT NULL,
    selisih numeric(12,3) NOT NULL
);


ALTER TABLE public."Opname" OWNER TO sultaf_prod_app;

--
-- Name: Opname_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."Opname_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."Opname_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: Opname_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."Opname_id_seq" OWNED BY public."Opname".id;


--
-- Name: Pengambilan; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."Pengambilan" (
    id integer NOT NULL,
    "bahanId" integer NOT NULL,
    "userId" integer NOT NULL,
    tanggal timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "dariSisa" numeric(12,3) DEFAULT 0 NOT NULL,
    "dariStokBiasa" numeric(12,3) DEFAULT 0 NOT NULL,
    "jumlahSisa" numeric(12,3),
    status public."PengambilanStatus" DEFAULT 'OPEN'::public."PengambilanStatus" NOT NULL,
    "closedAt" timestamp(3) without time zone,
    "tanggalAsal" timestamp(3) without time zone,
    "indukSisaId" integer,
    "batchAsalLama" integer,
    "batchAsalBaru" integer
);


ALTER TABLE public."Pengambilan" OWNER TO sultaf_prod_app;

--
-- Name: Pengambilan_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."Pengambilan_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."Pengambilan_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: Pengambilan_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."Pengambilan_id_seq" OWNED BY public."Pengambilan".id;


--
-- Name: Pengaturan; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."Pengaturan" (
    kunci text NOT NULL,
    nilai text NOT NULL
);


ALTER TABLE public."Pengaturan" OWNER TO sultaf_prod_app;

--
-- Name: PesananBelanja; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."PesananBelanja" (
    id integer NOT NULL,
    tanggal timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "userId" integer NOT NULL,
    teks text NOT NULL,
    status public."PesananStatus" DEFAULT 'MENUNGGU'::public."PesananStatus" NOT NULL
);


ALTER TABLE public."PesananBelanja" OWNER TO sultaf_prod_app;

--
-- Name: PesananBelanja_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."PesananBelanja_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."PesananBelanja_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: PesananBelanja_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."PesananBelanja_id_seq" OWNED BY public."PesananBelanja".id;


--
-- Name: PesananItem; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."PesananItem" (
    id integer NOT NULL,
    "pesananId" integer NOT NULL,
    "bahanId" integer NOT NULL,
    "tokoId" integer NOT NULL,
    jumlah numeric(12,3) NOT NULL,
    "isChecked" boolean DEFAULT false NOT NULL
);


ALTER TABLE public."PesananItem" OWNER TO sultaf_prod_app;

--
-- Name: PesananItem_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."PesananItem_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."PesananItem_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: PesananItem_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."PesananItem_id_seq" OWNED BY public."PesananItem".id;


--
-- Name: Restock; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."Restock" (
    id integer NOT NULL,
    tanggal timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "tokoId" integer NOT NULL,
    "userId" integer NOT NULL
);


ALTER TABLE public."Restock" OWNER TO sultaf_prod_app;

--
-- Name: RestockItem; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."RestockItem" (
    id integer NOT NULL,
    "restockId" integer NOT NULL,
    "bahanId" integer NOT NULL,
    jumlah numeric(12,3) NOT NULL,
    "jumlahTersisa" numeric(12,3) NOT NULL,
    harga numeric(14,2),
    "expiredAt" timestamp(3) without time zone
);


ALTER TABLE public."RestockItem" OWNER TO sultaf_prod_app;

--
-- Name: RestockItem_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."RestockItem_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."RestockItem_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: RestockItem_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."RestockItem_id_seq" OWNED BY public."RestockItem".id;


--
-- Name: Restock_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."Restock_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."Restock_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: Restock_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."Restock_id_seq" OWNED BY public."Restock".id;


--
-- Name: SisaStok; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."SisaStok" (
    id integer NOT NULL,
    "bahanId" integer NOT NULL,
    "pengambilanId" integer,
    "indukId" integer,
    "batchAsalId" integer,
    jumlah numeric(12,3) NOT NULL,
    "tanggalAsal" timestamp(3) without time zone NOT NULL,
    "batasPakai" timestamp(3) without time zone,
    status public."SisaStatus" DEFAULT 'AKTIF'::public."SisaStatus" NOT NULL,
    "kodeStiker" text NOT NULL,
    "diputuskanOleh" integer,
    "catatanKeputusan" text,
    "diputuskanAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."SisaStok" OWNER TO sultaf_prod_app;

--
-- Name: SisaStok_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."SisaStok_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."SisaStok_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: SisaStok_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."SisaStok_id_seq" OWNED BY public."SisaStok".id;


--
-- Name: StockMovement; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."StockMovement" (
    id integer NOT NULL,
    "bahanId" integer NOT NULL,
    "userId" integer NOT NULL,
    tipe public."MoveType" NOT NULL,
    jumlah numeric(12,3) NOT NULL,
    catatan text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."StockMovement" OWNER TO sultaf_prod_app;

--
-- Name: StockMovement_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."StockMovement_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."StockMovement_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: StockMovement_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."StockMovement_id_seq" OWNED BY public."StockMovement".id;


--
-- Name: SupplierReview; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."SupplierReview" (
    id text NOT NULL,
    "tokoId" integer NOT NULL,
    "sourceUrl" text NOT NULL,
    "sourceReviewRef" text NOT NULL,
    "textKind" text NOT NULL,
    text text NOT NULL,
    "sourceDate" timestamp(3) without time zone,
    "accessedAt" timestamp(3) without time zone NOT NULL,
    "annotatedAspect" text NOT NULL,
    "annotatedSentiment" text NOT NULL,
    "nlpPrediction" jsonb NOT NULL
);


ALTER TABLE public."SupplierReview" OWNER TO sultaf_prod_app;

--
-- Name: Toko; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."Toko" (
    id integer NOT NULL,
    nama text NOT NULL,
    alamat text,
    "linkToko" text,
    "jumlahPenilaian" integer,
    "llmRingkasan" jsonb,
    "nlpRingkasan" jsonb,
    "profilPublik" jsonb,
    "publicId" text,
    "ratingPublik" numeric(3,2),
    "statusVerifikasi" text DEFAULT 'OPERATIONAL'::text NOT NULL,
    "tanggalAkses" timestamp(3) without time zone,
    "urlRating" text
);


ALTER TABLE public."Toko" OWNER TO sultaf_prod_app;

--
-- Name: Toko_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."Toko_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."Toko_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: Toko_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."Toko_id_seq" OWNED BY public."Toko".id;


--
-- Name: User; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public."User" (
    id integer NOT NULL,
    nama text NOT NULL,
    username text NOT NULL,
    "passwordHash" text NOT NULL,
    role public."Role" NOT NULL,
    aktif boolean DEFAULT true NOT NULL,
    "gagalN" integer DEFAULT 0 NOT NULL,
    "terkunciSampai" timestamp(3) without time zone
);


ALTER TABLE public."User" OWNER TO sultaf_prod_app;

--
-- Name: User_id_seq; Type: SEQUENCE; Schema: public; Owner: sultaf_prod_app
--

CREATE SEQUENCE public."User_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE public."User_id_seq" OWNER TO sultaf_prod_app;

--
-- Name: User_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: sultaf_prod_app
--

ALTER SEQUENCE public."User_id_seq" OWNED BY public."User".id;


--
-- Name: _prisma_migrations; Type: TABLE; Schema: public; Owner: sultaf_prod_app
--

CREATE TABLE public._prisma_migrations (
    id character varying(36) NOT NULL,
    checksum character varying(64) NOT NULL,
    finished_at timestamp with time zone,
    migration_name character varying(255) NOT NULL,
    logs text,
    rolled_back_at timestamp with time zone,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    applied_steps_count integer DEFAULT 0 NOT NULL
);


ALTER TABLE public._prisma_migrations OWNER TO sultaf_prod_app;

--
-- Name: BahanBaku id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."BahanBaku" ALTER COLUMN id SET DEFAULT nextval('public."BahanBaku_id_seq"'::regclass);


--
-- Name: BahanToko id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."BahanToko" ALTER COLUMN id SET DEFAULT nextval('public."BahanToko_id_seq"'::regclass);


--
-- Name: ChatCart id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChatCart" ALTER COLUMN id SET DEFAULT nextval('public."ChatCart_id_seq"'::regclass);


--
-- Name: ChatCartItem id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChatCartItem" ALTER COLUMN id SET DEFAULT nextval('public."ChatCartItem_id_seq"'::regclass);


--
-- Name: ChatPurchaseRequest id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChatPurchaseRequest" ALTER COLUMN id SET DEFAULT nextval('public."ChatPurchaseRequest_id_seq"'::regclass);


--
-- Name: ChecklistItem id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChecklistItem" ALTER COLUMN id SET DEFAULT nextval('public."ChecklistItem_id_seq"'::regclass);


--
-- Name: NotifikasiLog id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."NotifikasiLog" ALTER COLUMN id SET DEFAULT nextval('public."NotifikasiLog_id_seq"'::regclass);


--
-- Name: Opname id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Opname" ALTER COLUMN id SET DEFAULT nextval('public."Opname_id_seq"'::regclass);


--
-- Name: Pengambilan id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Pengambilan" ALTER COLUMN id SET DEFAULT nextval('public."Pengambilan_id_seq"'::regclass);


--
-- Name: PesananBelanja id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."PesananBelanja" ALTER COLUMN id SET DEFAULT nextval('public."PesananBelanja_id_seq"'::regclass);


--
-- Name: PesananItem id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."PesananItem" ALTER COLUMN id SET DEFAULT nextval('public."PesananItem_id_seq"'::regclass);


--
-- Name: Restock id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Restock" ALTER COLUMN id SET DEFAULT nextval('public."Restock_id_seq"'::regclass);


--
-- Name: RestockItem id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."RestockItem" ALTER COLUMN id SET DEFAULT nextval('public."RestockItem_id_seq"'::regclass);


--
-- Name: SisaStok id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."SisaStok" ALTER COLUMN id SET DEFAULT nextval('public."SisaStok_id_seq"'::regclass);


--
-- Name: StockMovement id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."StockMovement" ALTER COLUMN id SET DEFAULT nextval('public."StockMovement_id_seq"'::regclass);


--
-- Name: Toko id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Toko" ALTER COLUMN id SET DEFAULT nextval('public."Toko_id_seq"'::regclass);


--
-- Name: User id; Type: DEFAULT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."User" ALTER COLUMN id SET DEFAULT nextval('public."User_id_seq"'::regclass);


--
-- Name: BahanBaku BahanBaku_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."BahanBaku"
    ADD CONSTRAINT "BahanBaku_pkey" PRIMARY KEY (id);


--
-- Name: BahanToko BahanToko_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."BahanToko"
    ADD CONSTRAINT "BahanToko_pkey" PRIMARY KEY (id);


--
-- Name: ChatCartItem ChatCartItem_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChatCartItem"
    ADD CONSTRAINT "ChatCartItem_pkey" PRIMARY KEY (id);


--
-- Name: ChatCart ChatCart_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChatCart"
    ADD CONSTRAINT "ChatCart_pkey" PRIMARY KEY (id);


--
-- Name: ChatPurchaseRequest ChatPurchaseRequest_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChatPurchaseRequest"
    ADD CONSTRAINT "ChatPurchaseRequest_pkey" PRIMARY KEY (id);


--
-- Name: ChecklistItem ChecklistItem_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChecklistItem"
    ADD CONSTRAINT "ChecklistItem_pkey" PRIMARY KEY (id);


--
-- Name: NotifikasiLog NotifikasiLog_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."NotifikasiLog"
    ADD CONSTRAINT "NotifikasiLog_pkey" PRIMARY KEY (id);


--
-- Name: Opname Opname_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Opname"
    ADD CONSTRAINT "Opname_pkey" PRIMARY KEY (id);


--
-- Name: Pengambilan Pengambilan_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Pengambilan"
    ADD CONSTRAINT "Pengambilan_pkey" PRIMARY KEY (id);


--
-- Name: Pengaturan Pengaturan_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Pengaturan"
    ADD CONSTRAINT "Pengaturan_pkey" PRIMARY KEY (kunci);


--
-- Name: PesananBelanja PesananBelanja_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."PesananBelanja"
    ADD CONSTRAINT "PesananBelanja_pkey" PRIMARY KEY (id);


--
-- Name: PesananItem PesananItem_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."PesananItem"
    ADD CONSTRAINT "PesananItem_pkey" PRIMARY KEY (id);


--
-- Name: RestockItem RestockItem_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."RestockItem"
    ADD CONSTRAINT "RestockItem_pkey" PRIMARY KEY (id);


--
-- Name: Restock Restock_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Restock"
    ADD CONSTRAINT "Restock_pkey" PRIMARY KEY (id);


--
-- Name: SisaStok SisaStok_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."SisaStok"
    ADD CONSTRAINT "SisaStok_pkey" PRIMARY KEY (id);


--
-- Name: StockMovement StockMovement_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."StockMovement"
    ADD CONSTRAINT "StockMovement_pkey" PRIMARY KEY (id);


--
-- Name: SupplierReview SupplierReview_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."SupplierReview"
    ADD CONSTRAINT "SupplierReview_pkey" PRIMARY KEY (id);


--
-- Name: Toko Toko_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Toko"
    ADD CONSTRAINT "Toko_pkey" PRIMARY KEY (id);


--
-- Name: User User_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."User"
    ADD CONSTRAINT "User_pkey" PRIMARY KEY (id);


--
-- Name: _prisma_migrations _prisma_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public._prisma_migrations
    ADD CONSTRAINT _prisma_migrations_pkey PRIMARY KEY (id);


--
-- Name: BahanToko_bahanId_tokoId_key; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE UNIQUE INDEX "BahanToko_bahanId_tokoId_key" ON public."BahanToko" USING btree ("bahanId", "tokoId");


--
-- Name: ChatCartItem_cartId_idx; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE INDEX "ChatCartItem_cartId_idx" ON public."ChatCartItem" USING btree ("cartId");


--
-- Name: ChatCart_userId_conversationId_key; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE UNIQUE INDEX "ChatCart_userId_conversationId_key" ON public."ChatCart" USING btree ("userId", "conversationId");


--
-- Name: ChatPurchaseRequest_status_createdAt_idx; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE INDEX "ChatPurchaseRequest_status_createdAt_idx" ON public."ChatPurchaseRequest" USING btree (status, "createdAt");


--
-- Name: ChatPurchaseRequest_userId_conversationId_cartVersion_key; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE UNIQUE INDEX "ChatPurchaseRequest_userId_conversationId_cartVersion_key" ON public."ChatPurchaseRequest" USING btree ("userId", "conversationId", "cartVersion");


--
-- Name: ChecklistItem_teks_key; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE UNIQUE INDEX "ChecklistItem_teks_key" ON public."ChecklistItem" USING btree (teks);


--
-- Name: NotifikasiLog_kunci_key; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE UNIQUE INDEX "NotifikasiLog_kunci_key" ON public."NotifikasiLog" USING btree (kunci);


--
-- Name: Pengambilan_status_tanggal_idx; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE INDEX "Pengambilan_status_tanggal_idx" ON public."Pengambilan" USING btree (status, tanggal);


--
-- Name: RestockItem_bahanId_expiredAt_idx; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE INDEX "RestockItem_bahanId_expiredAt_idx" ON public."RestockItem" USING btree ("bahanId", "expiredAt");


--
-- Name: SisaStok_bahanId_status_tanggalAsal_idx; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE INDEX "SisaStok_bahanId_status_tanggalAsal_idx" ON public."SisaStok" USING btree ("bahanId", status, "tanggalAsal");


--
-- Name: SisaStok_kodeStiker_key; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE UNIQUE INDEX "SisaStok_kodeStiker_key" ON public."SisaStok" USING btree ("kodeStiker");


--
-- Name: StockMovement_bahanId_createdAt_idx; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE INDEX "StockMovement_bahanId_createdAt_idx" ON public."StockMovement" USING btree ("bahanId", "createdAt");


--
-- Name: SupplierReview_tokoId_idx; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE INDEX "SupplierReview_tokoId_idx" ON public."SupplierReview" USING btree ("tokoId");


--
-- Name: Toko_publicId_key; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE UNIQUE INDEX "Toko_publicId_key" ON public."Toko" USING btree ("publicId");


--
-- Name: User_username_key; Type: INDEX; Schema: public; Owner: sultaf_prod_app
--

CREATE UNIQUE INDEX "User_username_key" ON public."User" USING btree (username);


--
-- Name: BahanToko BahanToko_bahanId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."BahanToko"
    ADD CONSTRAINT "BahanToko_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES public."BahanBaku"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: BahanToko BahanToko_tokoId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."BahanToko"
    ADD CONSTRAINT "BahanToko_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES public."Toko"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: ChatCartItem ChatCartItem_cartId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChatCartItem"
    ADD CONSTRAINT "ChatCartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES public."ChatCart"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ChatCart ChatCart_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."ChatCart"
    ADD CONSTRAINT "ChatCart_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Opname Opname_bahanId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Opname"
    ADD CONSTRAINT "Opname_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES public."BahanBaku"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Opname Opname_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Opname"
    ADD CONSTRAINT "Opname_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Pengambilan Pengambilan_bahanId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Pengambilan"
    ADD CONSTRAINT "Pengambilan_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES public."BahanBaku"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Pengambilan Pengambilan_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Pengambilan"
    ADD CONSTRAINT "Pengambilan_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: PesananBelanja PesananBelanja_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."PesananBelanja"
    ADD CONSTRAINT "PesananBelanja_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: PesananItem PesananItem_bahanId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."PesananItem"
    ADD CONSTRAINT "PesananItem_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES public."BahanBaku"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: PesananItem PesananItem_pesananId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."PesananItem"
    ADD CONSTRAINT "PesananItem_pesananId_fkey" FOREIGN KEY ("pesananId") REFERENCES public."PesananBelanja"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: PesananItem PesananItem_tokoId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."PesananItem"
    ADD CONSTRAINT "PesananItem_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES public."Toko"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: RestockItem RestockItem_bahanId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."RestockItem"
    ADD CONSTRAINT "RestockItem_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES public."BahanBaku"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: RestockItem RestockItem_restockId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."RestockItem"
    ADD CONSTRAINT "RestockItem_restockId_fkey" FOREIGN KEY ("restockId") REFERENCES public."Restock"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Restock Restock_tokoId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Restock"
    ADD CONSTRAINT "Restock_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES public."Toko"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Restock Restock_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."Restock"
    ADD CONSTRAINT "Restock_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: SisaStok SisaStok_bahanId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."SisaStok"
    ADD CONSTRAINT "SisaStok_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES public."BahanBaku"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: SisaStok SisaStok_diputuskanOleh_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."SisaStok"
    ADD CONSTRAINT "SisaStok_diputuskanOleh_fkey" FOREIGN KEY ("diputuskanOleh") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: SisaStok SisaStok_indukId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."SisaStok"
    ADD CONSTRAINT "SisaStok_indukId_fkey" FOREIGN KEY ("indukId") REFERENCES public."SisaStok"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: SisaStok SisaStok_pengambilanId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."SisaStok"
    ADD CONSTRAINT "SisaStok_pengambilanId_fkey" FOREIGN KEY ("pengambilanId") REFERENCES public."Pengambilan"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: StockMovement StockMovement_bahanId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."StockMovement"
    ADD CONSTRAINT "StockMovement_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES public."BahanBaku"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: StockMovement StockMovement_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."StockMovement"
    ADD CONSTRAINT "StockMovement_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: SupplierReview SupplierReview_tokoId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: sultaf_prod_app
--

ALTER TABLE ONLY public."SupplierReview"
    ADD CONSTRAINT "SupplierReview_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES public."Toko"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--

\unrestrict Y284sW76llThcJESalDotbMtyVhi4vft7cQTGAVy2PY6m10esfQxo2zSRQtRfhS

