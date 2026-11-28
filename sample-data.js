/**
 * Realistic sample CSV datasets for immediate out-of-the-box testing
 * in Autonomous Data & Market Analyst.
 */

export const SAMPLE_DATASETS = {
  ecommerce: {
    id: 'ecommerce',
    name: 'E-Commerce Sales Trends 2026',
    filename: 'ecommerce_sales_trends_2026.csv',
    badge: 'Retail & Growth',
    description: '24 monthly regional cohorts across AI Wearables, Smart Home, Audio Tech, and Eco Accessories with discount, ad spend, and return rate signals.',
    suggestedGoal: 'Find top growth drivers, highest-ROI channels, and return-rate anomalies across 2026 categories.',
    csv: `date,region,category,channel,units_sold,unit_price,revenue,discount_pct,marketing_spend,return_rate_pct
2026-01-15,North America,AI Wearables,Direct Web,420,249,104580,5,14200,2.8
2026-01-15,Europe,Smart Home,Marketplace,310,189,58590,10,9800,4.1
2026-01-15,APAC,Audio Tech,Social Commerce,510,159,81090,8,11400,3.2
2026-01-15,LATAM,Eco Accessories,Email,260,59,15340,12,2400,3.9
2026-02-15,North America,AI Wearables,Social Commerce,590,249,146910,5,16800,2.6
2026-02-15,Europe,Smart Home,Direct Web,295,189,55755,8,9100,3.7
2026-02-15,APAC,AI Wearables,Social Commerce,640,239,152960,6,17500,2.9
2026-02-15,LATAM,Audio Tech,Marketplace,210,159,33390,28,7900,14.8
2026-03-15,North America,AI Wearables,Social Commerce,745,259,192955,4,19400,2.4
2026-03-15,Europe,Eco Accessories,Direct Web,380,64,24320,5,3100,2.1
2026-03-15,APAC,Smart Home,Marketplace,430,195,83850,10,12200,4.5
2026-03-15,LATAM,Eco Accessories,Social Commerce,340,59,20060,10,3600,3.4
2026-04-15,North America,Smart Home,Direct Web,465,199,92535,6,11900,3.5
2026-04-15,Europe,AI Wearables,Social Commerce,680,249,169320,5,18100,2.7
2026-04-15,APAC,Audio Tech,Marketplace,490,155,75950,35,15600,17.2
2026-04-15,LATAM,AI Wearables,Direct Web,275,249,68475,7,8900,3.1
2026-05-15,North America,AI Wearables,Direct Web,890,259,230510,3,21200,2.2
2026-05-15,Europe,Audio Tech,Email,355,165,58575,8,6400,3.3
2026-05-15,APAC,AI Wearables,Social Commerce,940,249,234060,4,22500,2.5
2026-05-15,LATAM,Smart Home,Marketplace,185,189,34965,15,9200,6.8
2026-06-15,North America,Audio Tech,Social Commerce,530,169,89570,7,10800,3.0
2026-06-15,Europe,AI Wearables,Direct Web,790,259,204610,4,19300,2.3
2026-06-15,APAC,Eco Accessories,Direct Web,620,65,40300,5,4800,1.9
2026-06-15,LATAM,AI Wearables,Social Commerce,410,249,102090,6,11700,2.9`
  },

  marketplace: {
    id: 'marketplace',
    name: 'Digital Marketplace Item Prices',
    filename: 'digital_marketplace_item_prices.csv',
    badge: 'Market Pricing',
    description: '24 digital asset listings across NexusMarket, VoxelHub, CreatorVault, and SynthBazaar tracking supply, demand scores, 7-day price momentum, and 24h volume.',
    suggestedGoal: 'Identify underpriced high-demand assets, supply-squeeze price surges, and anomalous volume spikes.',
    csv: `listing_date,marketplace,item_category,item_name,rarity_tier,supply_count,demand_score,avg_price_usd,prev_7d_price_usd,volume_24h_usd
2026-06-01,NexusMarket,3D Game Assets,Cyberpunk Alley Kit v4,Epic,42,91,148.50,112.00,18420
2026-06-01,VoxelHub,UI Design Systems,GlassOS Enterprise Kit,Rare,185,84,79.00,74.50,11850
2026-06-01,CreatorVault,AI Prompt Packs,SQL Analyst Mega-Pack,Common,620,76,24.00,22.00,6720
2026-06-01,SynthBazaar,Synth Audio Kits,Analog Neon Pads Vol.3,Rare,130,68,49.50,51.00,4455
2026-06-03,NexusMarket,API Datasets,Global SaaS Pricing Index,Limited,18,96,390.00,265.00,27300
2026-06-03,VoxelHub,3D Game Assets,Modular Space Station,Epic,64,88,134.00,118.00,14740
2026-06-03,CreatorVault,UI Design Systems,Fintech Dark Dashboard,Rare,210,82,68.00,64.00,9520
2026-06-03,SynthBazaar,AI Prompt Packs,Vision Agent Workflows,Common,540,71,29.00,27.50,5800
2026-06-05,NexusMarket,3D Game Assets,Low-Poly Forest Biome,Common,480,58,32.00,34.00,2880
2026-06-05,VoxelHub,API Datasets,E-Com Checkout Telemetry,Limited,14,94,445.00,310.00,26700
2026-06-05,CreatorVault,Synth Audio Kits,Lo-Fi Focus Stems Pro,Common,390,63,19.50,21.00,2340
2026-06-05,SynthBazaar,UI Design Systems,Spatial AR Component Set,Epic,55,89,165.00,132.00,16500
2026-06-07,NexusMarket,UI Design Systems,DevTools Canvas Kit,Rare,160,85,84.00,72.00,12600
2026-06-07,VoxelHub,AI Prompt Packs,Quant Strategy Prompts,Rare,145,90,54.00,39.00,14580
2026-06-07,CreatorVault,3D Game Assets,Hyperreal Mech Rig,Limited,12,98,520.00,360.00,31200
2026-06-07,SynthBazaar,API Datasets,Crypto Orderbook Snapshot,Epic,38,79,215.00,225.00,8170
2026-06-09,NexusMarket,Synth Audio Kits,Neural Foley FX Suite,Epic,48,86,118.00,95.00,11800
2026-06-09,VoxelHub,3D Game Assets,Stylized RPG Weapons,Common,510,61,27.00,28.50,3240
2026-06-09,CreatorVault,API Datasets,B2B Churn Benchmark 2026,Rare,95,87,195.00,168.00,15600
2026-06-09,SynthBazaar,AI Prompt Packs,Legacy Bot Scripts,Common,740,29,12.00,19.50,720
2026-06-11,NexusMarket,API Datasets,Retail Foot-Traffic Feed,Limited,11,97,610.00,420.00,36600
2026-06-11,VoxelHub,UI Design Systems,AI Copilot UI Boilerplate,Epic,72,92,142.00,108.00,21300
2026-06-11,CreatorVault,Synth Audio Kits,Cinematic Sub-Bass Pack,Rare,155,74,46.00,44.00,5520
2026-06-11,SynthBazaar,3D Game Assets,Abandoned Metro Diorama,Rare,118,81,92.00,85.00,10120`
  }
};
