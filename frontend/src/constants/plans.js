export const SUBSCRIPTION_PLANS = [
  {
    key: 'starter',
    name: 'Starter',
    price: 99,
    period: 'per month',
    credits: 150,
    description: 'For individuals looking to explore AI visibility and scan key prompts.',
    features: [
      { label: '150 credits/month', available: true },
      { label: 'All AI platforms (ChatGPT, Perplexity, AI Overviews)', available: true },
      { label: 'Up to 1 active project', available: true },
    ],
    gradient: 'from-blue-500 to-cyan-500',
    border: 'border-blue-500/30',
  },
  {
    key: 'pro',
    name: 'Pro',
    price: 149,
    period: 'per month',
    credits: 500,
    description: 'For companies and teams ready to monitor AI rankings more actively.',
    features: [
      { label: '500 credits/month', available: true },
      { label: 'All AI platforms (ChatGPT, Perplexity, AI Overviews)', available: true },
      { label: 'Up to 3 active projects', available: true },
    ],
    gradient: 'from-purple-500 to-pink-500',
    border: 'border-purple-500/30',
    popular: true,
  },
  {
    key: 'agency',
    name: 'Agency',
    price: 249,
    period: 'per month',
    credits: 1000,
    description: 'For agencies and enterprises managing multiple clients, campaigns, or brands.',
    features: [
      { label: '1000 credits/month', available: true },
      { label: 'All AI platforms (ChatGPT, Perplexity, AI Overviews)', available: true },
      { label: 'Up to 20 active projects', available: true },
    ],
    gradient: 'from-pink-500 to-rose-500',
    border: 'border-pink-500/30',
  },
];

export const TOPUP_OPTIONS = [
  {
    key: 'topup50',
    credits: 50,
    price: 20,
    pricePerCredit: 0.4,
    description: 'Add 50 extra credits to run more credibility checks. Perfect for small boosts when you run out of your monthly credits.',
  },
  {
    key: 'topup100',
    credits: 100,
    price: 40,
    pricePerCredit: 0.4,
    description: 'Add 100 credits to your account. Ideal for extending reports or handling busier research weeks.',
  },
  {
    key: 'topup200',
    credits: 200,
    price: 80,
    pricePerCredit: 0.4,
    description: 'Add 200 credits instantly. Great for agencies, power users, or anyone looking for prompt volume without changing plans.',
  },
];
