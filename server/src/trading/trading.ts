/**
 * AI Trading Bot Framework
 * Supports crypto trade types via CCXT:
 * - Spot, Margin, Futures, Perps, DEX
 * - Long/Short directions
 * WARNING: Trading involves substantial financial risk.
 */

import * as ccxt from 'ccxt';
import { v4 as uuidv4 } from 'uuid';
import fs from 'node:fs';
import path from 'node:path';

// ============================================================
// Types & Interfaces
// ============================================================

export type TradeDirection = 'long' | 'short';

export type OrderType = 'market' | 'limit' | 'stop' | 'stop_limit';

export interface MarketInfo {
  symbol: string;
  base: string;
  quote: string;
  status: 'active' | 'inactive' | 'loading';
  precision: number;
  lotSize: number;
  marginMode?: 'isolated' | 'cross';
}

export interface TradePosition {
  id: string;
  symbol: string;
  direction: TradeDirection;
  entryPrice: number;
  size: number;
  entryTime: number;
  markPrice: number;
  unrealizedPnl: number;
  liquidationPrice: number;
  margin: number;
  status: 'open' | 'closed' | 'liquidated';
}

export interface BotConfig {
  exchangeId: string;
  market: string;
  tradeDirection: TradeDirection;
  tradeType: 'spot' | 'margin' | 'futures' | 'perp' | 'option' | 'dex';
  leverage?: number;
  marginMode?: 'isolated' | 'cross';
  maxPositionSize?: number;
  stopLoss?: number;
  takeProfit?: number;
  positionSize?: number;
  aiStrategy?: 'mean_reversion' | 'trend_following' | 'breakout' | 'custom';
  riskPerTrade?: number;
}

export interface AIAnalysis {
  signal: 'buy' | 'sell' | 'hold';
  confidence: number;
  reasoning: string;
  priceTarget?: number;
  stopLoss?: number;
  timeframe: string;
}

// ============================================================
// Exchange Wrapper
// ============================================================

// @ts-ignore - ccxt type definitions are broad and TS version compat
/* eslint-disable */
// @ts-ignore - ccxt type definitions are broad and TS version compat
export class ExchangeWrapper {
  public exchange: ccxt.Exchange;
  public config: BotConfig;

  constructor(config: BotConfig) {
    this.config = config;
    this.exchange = this.initializeExchange();
  }

  private initializeExchange(): ccxt.Exchange {
    const ExchangeClass: any = (ccxt as any)[this.config.exchangeId];
    if (!ExchangeClass) {
      throw new Error(`Exchange ${this.config.exchangeId} not supported by CCXT`);
    }

    const apiKey = process.env[`${this.config.exchangeId.toUpperCase()}_API_KEY`] || '';
    const secret = process.env[`${this.config.exchangeId.toUpperCase()}_API_SECRET`] || '';
    const password = process.env[`${this.config.exchangeId.toUpperCase()}_API_PASSWORD`] || '';

    // TODO: ccxt types are broad - we'll set options separately
    const baseConfig: ccxt.BaseExchange = {
      apiKey,
      secret,
      password,
      enableRateLimit: true,
      timeout: 30000,
    } as ccxt.BaseExchange;

    let defaultType: string;
    let options: Record<string, any> = {};

    if (this.config.exchangeId === 'binance') {
      defaultType = this.config.tradeType === 'spot' ? 'spot' : 'future';
      options = {
        defaultType,
        ...(this.config.leverage && { leverage: this.config.leverage }),
        ...(this.config.marginMode && { marginMode: this.config.marginMode }),
      };
    } else if (this.config.exchangeId === 'bybit' || this.config.exchangeId === 'bybitusdt') {
      defaultType = this.config.tradeType === 'spot' ? 'spot' : 'linear';
      options = {
        defaultType,
        ...(this.config.leverage && { leverage: this.config.leverage }),
      };
    } else if (this.config.tradeType === 'dex') {
      defaultType = 'spot';
    } else {
      defaultType = 'spot';
      options = {};
    }

    const ex = new ExchangeClass({
      ...baseConfig,
      options,
    });

    if (this.config.leverage && this.config.market) {
      try {
        (ex as any).setLeverage(this.config.leverage, this.config.market);
      } catch (e) {
        // Continue anyway
      }
    }

    return ex;
  }

  // Market operations
  public async fetchTicker(): Promise<{
    last: number; bid: number; ask: number;
    high: number; low: number; percentage: number;
    timestamp: number;
  }> {
    // @ts-ignore - ccxt types may differ from actual return
    const ticker = await this.exchange.fetchTicker(this.config.market);
    return {
      last: ticker.last as number, bid: ticker.bid as number, ask: ticker.ask as number,
      high: ticker.high as number, low: ticker.low as number, percentage: ticker.percentage as number,
      timestamp: ticker.timestamp as number,
    };
  }

    public async fetchOHLCV(timeframe: string = '1h', limit: number = 100): Promise<any> {
    // @ts-ignore - ccxt type mappings
    const ohlcv = await this.exchange.fetchOHLCV(this.config.market, timeframe, undefined, limit);
    return ohlcv.map((candle: any) => [
      candle[0], candle[1], candle[2], candle[3], candle[4],
    ]);
  }

// @ts-ignore - ccxt type definitions
  public async fetchMarkets(): Promise<MarketInfo[]> {
    const markets = await this.exchange.loadMarkets();
    const result: MarketInfo[] = [];

    for (const [symbol, market] of Object.entries(markets)) {
      if (symbol === this.config.market || symbol.endsWith(`/${this.config.market}`)) {
        const precision = market?.precision?.base ?? 8;
        const lotSize = market?.limits?.amount?.min ?? 0.001;
        const marketAny = market as any;
        result.push({
          symbol,
          base: marketAny.baseCurrency,
          quote: marketAny.quoteCurrency,
          status: marketAny.status === 'active' ? 'active' : 'inactive',
          precision,
          lotSize,
          marginMode: marketAny.margin ? marketAny.margin.mode : undefined,
        });
      }
    }
    return result;
  }

  // @ts-ignore - ccxt type definitions
  // Trailing stop management
  private trailingStops: Map<string, { stopPrice: number; trailDistance: number; positionDirection: TradeDirection; }> = new Map();

  // @ts-ignore - ccxt type definitions
// Order execution
  public async executeOrder(
    side: 'buy' | 'sell',
    orderType: OrderType,
    price?: number,
    amount?: number
  ): Promise<{
    id: string; status: string; filled: number;
    average: number; timestamp: number; symbol: string;
  }> {
    let ccxtType: string;

    if (orderType === 'market') {
      ccxtType = 'market';
    } else if (orderType === 'limit') {
      if (!price) throw new Error('Price required for limit orders');
      ccxtType = 'limit';
    } else if (orderType === 'stop') {
      ccxtType = 'stop';
    } else if (orderType === 'stop_limit') {
      if (!price) throw new Error('Price required for stop-limit orders');
      ccxtType = 'stop_limit';
    } else {
      ccxtType = 'market';
    }

    const ccxtSide: 'buy' | 'sell' = side === 'buy' ? 'buy' : 'sell';

    const orderParams: any = {
      symbol: this.config.market,
      type: ccxtType,
      side: ccxtSide,
    };

    if (price && ccxtType !== 'market') {
      orderParams.price = price;
    }
    if (amount) {
      orderParams.amount = amount;
    }

    try {
      const order = await this.exchange.createOrder(this.config.market, ccxtType, ccxtSide, amount ?? undefined, price);
      return {
        id: order.id,
        status: order.status,
        filled: order.filled,
        average: order.average,
        timestamp: order.timestamp,
        symbol: order.symbol,
      };
    } catch (error: any) {
      throw new Error(`Order execution failed: ${error.message}`);
    }
  }

  public async cancelOrder(orderId: string): Promise<boolean> {
    try {
      await this.exchange.cancelOrder(orderId, this.config.market);
      return true;
    } catch (error) {
      return false;
    }
  }

  // Trailing stop management
  public setTrailingStop(positionId: string, trailDistancePercent: number, positionDirection: TradeDirection): void {
    const leverage = this.config.leverage || 1;
    this.exchange.getTicker().then(ticker => {
      const entryPrice = ticker.last;
      const trailDistance = entryPrice * (trailDistancePercent / 100) / leverage;
      this.trailingStops.set(positionId, {
        stopPrice: entryPrice,
        trailDistance: trailDistance,
        positionDirection: positionDirection
      });
    }).catch(() => {
      this.trailingStops.set(positionId, {
        stopPrice: 0,
        trailDistance: 0,
        positionDirection: positionDirection
      });
    });
  }

  public updateTrailingStop(positionId: string, currentPrice: number): number | null {
    const trailingStop = this.trailingStops.get(positionId);
    if (!trailingStop) return null;

    if (trailingStop.stopPrice === 0) {
      trailingStop.stopPrice = currentPrice;
    }

    // Trail stop based on position direction
    if (trailingStop.positionDirection === 'long') {
      // For long: trail stop up (for buy positions)
      const priceChange = currentPrice - trailingStop.stopPrice;
      if (priceChange > trailingStop.trailDistance) {
        // Move stop to break-even or trail distance
        trailingStop.stopPrice = currentPrice - trailingStop.trailDistance;
      }
    } else if (trailingStop.positionDirection === 'short') {
      // For short: trail stop down (for sell positions)
      const priceChange = trailingStop.stopPrice - currentPrice;
      if (priceChange > trailingStop.trailDistance) {
        trailingStop.stopPrice = currentPrice + trailingStop.trailDistance;
      }
    }

    return trailingStop.stopPrice;
  }

  public async fetchBalance(): Promise<ccxt.Balance> {
    return this.exchange.fetchBalance();
  }

  // Position management
  public async openPosition(
    direction: TradeDirection,
    price: number,
    size: number
  ): Promise<TradePosition> {
    const positionId = uuidv4();
    const timestamp = Date.now();

    await this.executeOrder(direction === 'long' ? 'buy' : 'sell', 'market', undefined, size);

    const orders = await this.exchange.fetchOpenOrders(this.config.market);
    const openOrder = orders.find((o: any) => o.id === positionId || o.status === 'open');

    const entryPrice = openOrder ? openOrder.average : price;
    const liquidationPrice = this.calculateLiquidationPrice(direction, entryPrice, size);

    const position: TradePosition = {
      id: positionId,
      symbol: this.config.market,
      direction,
      entryPrice,
      size,
      entryTime: timestamp,
      markPrice: entryPrice,
      unrealizedPnl: 0,
      liquidationPrice,
      margin: size * entryPrice,
      status: 'open',
    };

    this.savePosition(position);
    return position;
  }

  private calculateLiquidationPrice(
    direction: TradeDirection, entryPrice: number, size: number
  ): number {
    const leverage = this.config.leverage || 1;
    const maintenanceRate = 0.05;

    if (direction === 'long') {
      const liquidationWidth = (1 - maintenanceRate) / leverage;
      return entryPrice * (1 - liquidationWidth);
    } else {
      const liquidationWidth = (1 - maintenanceRate) / leverage;
      return entryPrice * (1 + liquidationWidth);
    }
  }

  public async closePosition(positionId: string): Promise<{
    profit: number; roi: number; duration: number;
  }> {
    const positions = this.loadPositions();
    const position = positions.find((p: TradePosition) => p.id === positionId);

    if (!position || position.status !== 'open') {
      throw new Error('Position not found or already closed');
    }

    const side = position.direction === 'long' ? 'sell' : 'buy';
    await this.executeOrder(side, 'market');

    const priceDiff = position.markPrice - position.entryPrice;
    let profit: number;

    if (position.direction === 'long') {
      profit = position.size * priceDiff;
    } else {
      profit = position.size * (-priceDiff);
    }

    const roi = (profit / (position.size * position.entryPrice)) * 100;

    position.status = 'closed';
    position.unrealizedPnl = profit;
    this.savePosition(position);

    return { profit, roi, duration: Date.now() - position.entryTime };
  }

  // Risk management
  public async calculatePositionSize(
    balance: number, entryPrice: number, signal: AIAnalysis
  ): Promise<{
    size: number; riskAmount: number;
    stopLossPrice: number; takeProfitPrice: number;
  }> {
    const riskPercent = this.config.riskPerTrade ?? 2;
    const riskAmount = balance * (riskPercent / 100);

    let slDistance: number;
    if (this.config.tradeType === 'spot') {
      slDistance = (this.config.stopLoss ?? 5) / 100;
    } else {
      const leverage = this.config.leverage ?? 1;
      slDistance = (this.config.stopLoss ?? 3) / 100 / leverage;
    }

    let size: number;
    let stopLossPrice: number;
    let takeProfitPrice: number;

    if (signal.signal === 'buy') {
      stopLossPrice = entryPrice * (1 - slDistance);
      takeProfitPrice = entryPrice * (1 + (this.config.takeProfit ?? 10) / 100);
      size = riskAmount / (entryPrice * slDistance);
    } else {
      stopLossPrice = entryPrice * (1 + slDistance);
      takeProfitPrice = entryPrice * (1 - (this.config.takeProfit ?? 10) / 100);
      size = riskAmount / (entryPrice * slDistance);
    }

    const maxSize = (balance * (this.config.maxPositionSize ?? 20) / 100) / entryPrice;
    size = Math.min(size, maxSize);

    const precision = this.getMarketPrecision();
    size = Math.round(size * Math.pow(10, precision)) / Math.pow(10, precision);

    return { size, riskAmount, stopLossPrice, takeProfitPrice };
  }

  private getMarketPrecision(): number {
    const markets = this.exchange.markets;
    if (markets[this.config.market]) {
      return markets[this.config.market].precision?.amount ?? 8;
    }
    return 8;
  }

  // Public getter for market precision number
  public getMarketPrecisionNumber(): number {
    return this.getMarketPrecision();
  }

  // Public getter for exchange
  public getExchange(): ccxt.Exchange {
    return this.exchange;
  }

  // Public method to load positions
  public loadPositions(): TradePosition[] {
    return this.loadPositionsInternal();
  }

  // Internal method to load positions
  private loadPositionsInternal(): TradePosition[] {
    try {
      if (fs.existsSync(this.positionsFile)) {
        return JSON.parse(fs.readFileSync(this.positionsFile, 'utf8'));
      }
    } catch (error) {
      console.error('Error loading positions:', error);
    }
    return [];
  }

  // AI analysis
  public async analyzeMarket(withAI: boolean = true): Promise<AIAnalysis> {
    const ticker = await this.fetchTicker();
    const ohlcv = await this.fetchOHLCV('1h', 150);
    const analysis = this.technicalAnalysis(ohlcv);

    if (withAI) {
      return {
        signal: analysis.signal,
        confidence: analysis.confidence,
        reasoning: analysis.reasoning,
        timeframe: '1h',
      };
    }

    return {
      signal: 'hold',
      confidence: 50,
      reasoning: 'AI analysis disabled',
      timeframe: '1h',
    };
  }

// @ts-ignore - ccxt type definitions
  private technicalAnalysis(ohlcv: Array<[number, number, number, number, number]>): {
    signal: 'buy' | 'sell' | 'hold';
    confidence: number;
    reasoning: string;
  } {
    if (ohlcv.length < 20) {
      return { signal: 'hold', confidence: 50, reasoning: 'Not enough data' };
    }

    const closes = ohlcv.map(c => c[4]);
    const currentPrice = closes[closes.length - 1];

    // Simple SMA-based signal
    const sma20 = this.calculateSMA(closes, 20);
    const sma50 = this.calculateSMA(closes, 50);

    let signal: 'buy' | 'sell' | 'hold' = 'hold';
    let confidence = 50;
    let reasoning = '';

    if (currentPrice > sma50 && currentPrice > sma20) {
      signal = 'buy';
      confidence = 70;
      reasoning = `Price ${currentPrice.toFixed(2)} above 50 SMA ${sma50.toFixed(2)} - bullish trend`;
    } else if (currentPrice < sma50 && currentPrice < sma20) {
      signal = 'sell';
      confidence = 70;
      reasoning = `Price ${currentPrice.toFixed(2)} below 50 SMA ${sma50.toFixed(2)} - bearish trend`;
    } else {
      reasoning = `Price ${currentPrice.toFixed(2)} at 50 SMA ${sma50?.toFixed(2) || 'N/A'} - ranging market`;
    }

    return { signal, confidence, reasoning };
  }

  private calculateBollingerBands(prices: number[]): {
    upperBB: number;
    lowerBB: number;
    mean: number;
  } {
    if (prices.length < 20) {
      const mean = prices.reduce((a: number, b: number) => a + b, 0) / prices.length;
      return { upperBB: mean * 1.02, lowerBB: mean * 0.98, mean };
    }
    const twenty = prices.slice(-20);
    const mean = twenty.reduce((a: number, b: number) => a + b, 0) / twenty.length;
    const squaredDiffSum = twenty.reduce((a: number, b: number) => a + Math.pow(b - mean, 2), 0);
    const stdDev = Math.sqrt(squaredDiffSum / twenty.length);
    return { upperBB: mean + 2 * stdDev, lowerBB: mean - 2 * stdDev, mean };
  }

  private calculateATR(ohlcv: Array<[number, number, number, number, number]>, period: number = 14): number {
    if (ohlcv.length < period + 1) {
      return 0;
    }
    let trSum = 0;
    for (let i = ohlcv.length - period; i < ohlcv.length; i++) {
      const candle = ohlcv[i];
      const high = candle[2];
      const low = candle[3];
      const prevClose = ohlcv[i - 1]?.[4] ?? candle[1];
      const tr = Math.max(
        high - low,
        Math.abs(high - prevClose),
        Math.abs(low - prevClose)
      );
      trSum += tr;
    }
    return trSum / period;
  }

  private calculateRSI(prices: number[], period: number = 14): number {
    if (prices.length < period + 1) {
      return 50; // neutral RSI
    }
    let gains = 0;
    let losses = 0;
    for (let i = prices.length - period - 1; i < prices.length - 1; i++) {
      const change = prices[i + 1] - prices[i];
      if (change > 0) gains += change;
      else losses += Math.abs(change);
    }
    const rs = losses === 0 ? 100 : gains / losses;
    return 100 - (100 / (1 + rs));
  }

  private calculateMACD(prices: number[]): {
    macdLine: number;
    signalLine: number;
    histogram: number;
  } {
    const fastPeriod = 12;
    const slowPeriod = 26;
    const signalPeriod = 9;

    if (prices.length < slowPeriod + signalPeriod) {
      return { macdLine: 0, signalLine: 0, histogram: 0 };
    }

    const emaFast = this.calculateEMA(prices, fastPeriod);
    const emaSlow = this.calculateEMA(prices, slowPeriod);

    const macdLine = emaFast - emaSlow;
    const signalLine = this.calculateSignalLine(prices, signalPeriod);
    const histogram = macdLine - signalLine;

    return { macdLine, signalLine, histogram };
  }

  private calculateSignalLine(prices: number[], period: number): number {
    // simplified signal line calculation
    const emaData = this.calculateEMA(prices, period);
    return emaData;
  }

  private calculateEMA(prices: number[], period: number): number {
    if (prices.length < period) {
      return prices.reduce((a: number, b: number) => a + b, 0) / prices.length;
    }
    const multiplier = 2 / (period + 1);
    let ema = prices.slice(0, period).reduce((a: number, b: number) => a + b, 0) / period;
    for (let i = period; i < prices.length; i++) {
      ema = (prices[i] - ema) * multiplier + ema;
    }
    return ema;
  }

  private calculateSMA(prices: number[], period: number): number {
    if (prices.length < period) {
      return prices.reduce((a: number, b: number) => a + b, 0) / prices.length;
    }
    const subset = prices.slice(-period);
    return subset.reduce((a: number, b: number) => a + b, 0) / period;
  }

  // Persistence - positions
  private positionsFile: string;

  constructorInit(config: BotConfig) {
    this.positionsFile = path.join(
      process.cwd(),
      'data',
      `positions_${config.exchangeId}_${config.market.replace(/\//g, '_')}.json`
    );
  }

  private savePosition(position: TradePosition): void {
    const positions = this.loadPositions();
    positions.push(position);
    fs.mkdirSync(path.dirname(this.positionsFile), { recursive: true });
    fs.writeFileSync(this.positionsFile, JSON.stringify(positions, null, 2));
  }

  private loadPositions(): TradePosition[] {
    try {
      if (fs.existsSync(this.positionsFile)) {
        return JSON.parse(fs.readFileSync(this.positionsFile, 'utf8'));
      }
    } catch (error) {
      console.error('Error loading positions:', error);
    }
    return [];
  }
}

// @ts-ignore - ccxt type definitions are broad
// ============================================================
// Trading Bot Main Class
// ============================================================

export class TradingBot {
  public exchange: ExchangeWrapper;
  public config: BotConfig;
  private isRunning: boolean = false;
  private intervalId: NodeJS.Timeout | null = null;

  constructor(config: BotConfig) {
    this.config = config;
    this.exchange = new ExchangeWrapper(config);
  }

  start(): void {
    if (this.isRunning) {
      console.log('Trading bot already running');
      return;
    }

    this.isRunning = true;
    console.log(`Bot started: ${this.config.tradeDirection} ${this.config.tradeType} on ${this.config.market}`);

    this.runCycle();
    this.intervalId = setInterval(() => this.runCycle(), 5 * 60 * 1000);
  }

  stop(): void {
    this.isRunning = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    console.log('Trading bot stopped');
  }

  private async runCycle(): Promise<void> {
    try {
      console.log(`\n--- Cycle #${Math.floor(Date.now() / (5 * 60 * 1000))} ---`);

      const analysis = await this.exchange.analyzeMarket(true);
      console.log(`Signal: ${analysis.signal} (${analysis.confidence}%) - ${analysis.reasoning}`);

      const positions = this.exchange.loadPositions();
      const openPositions = positions.filter((p: TradePosition) => p.status === 'open');

      if (openPositions.length > 0) {
        console.log(`Open: ${openPositions.length}`);
        for (const pos of openPositions) {
          console.log(`  ${pos.direction} $${pos.entryPrice.toFixed(2)} PnL $${pos.unrealizedPnl.toFixed(2)}`);
        }
      }

      if (openPositions.length === 0 && analysis.signal !== 'hold') {
        await this.evaluateEntry(analysis);
      } else if (openPositions.length > 0 && analysis.signal === 'close') {
        for (const pos of openPositions) {
          await this.exchange.closePosition(pos.id);
          console.log(`Closed ${pos.id}`);
        }
      }

    } catch (error: any) {
      console.error('Cycle error:', error.message);
    }
  }

  private async evaluateEntry(analysis: AIAnalysis): Promise<void> {
    const balance = await this.exchange.fetchBalance();
    const quoteCurrency = this.config.market.split('/')[1];
    const balanceFree = balance[quoteCurrency]?.free ?? 0;

    console.log(`Balance: $${balanceFree.toFixed(2)}`);

    const ticker = await this.exchange.fetchTicker();
    const { size, riskAmount, stopLossPrice, takeProfitPrice } =
      await this.exchange.calculatePositionSize(balanceFree, ticker.last, analysis);

    console.log(`Size: ${size.toFixed(4)} | Risk: $${riskAmount.toFixed(2)}`);
    console.log(`SL: $${stopLossPrice.toFixed(2)} | TP: $${takeProfitPrice.toFixed(2)}`);

    try {
      const direction = analysis.signal === 'buy' ? 'long' : 'short';
      await this.exchange.openPosition(direction, ticker.last, size);
      console.log(`✅ Executed: ${direction} ${size} ${this.config.market}`);
    } catch (error: any) {
      console.error('❌ Trade failed:', error.message);
    }
  }

  // Backtesting functionality
  async runBacktest(years: number = 1): Promise<{
    totalTrades: number;
    winningTrades: number;
    losingTrades: number;
    winRate: number;
    totalProfit: number;
    averageProfit: number;
    maxDrawdown: number;
    finalBalance: number;
  }> {
    console.log(`🔄 Running backtest for ${years} year(s)...`);

    // Fetch historical data for the configured market
    const ohlcv = await this.exchange.fetchOHLCV('1d', 365 * years * 24 / 5); // Convert daily cycles to our 5-min cycles

    let balance = 10000; // Starting balance in USDT
    let peakBalance = balance;
    let maxDrawdown = 0;
    let totalTrades = 0;
    let winningTrades = 0;
    let losingTrades = 0;
    let totalProfit = 0;

    // Process each 5-minute cycle
    const cycleCount = ohlcv.length;
    const riskPerTrade = this.config.riskPerTrade ?? 2;

    for (let i = 100; i < cycleCount; i++) { // Skip first 100 candles for warmup
      const cycleOhlcv = ohlcv.slice(i - 50, i + 1); // 50 candles = ~8.3 hours at 1h timeframe
      const analysis = this.exchange.technicalAnalysis(cycleOhlcv as any);

      if (analysis.signal === 'hold') continue;

      // Get current price
      const currentPrice = ohlcv[i][4];

      // Calculate position size
      const positionSize = (balance * (riskPerTrade / 100)) / currentPrice;

      // Determine entry and exit prices based on signal
      let entryPrice = currentPrice;
      let exitPrice: number;
      let tradeDuration = 0;

      if (analysis.signal === 'buy') {
        // Simulate trade: exit when signal reverses or after 20 cycles
        const exitIndex = Math.min(i + 20, cycleCount - 1);
        exitPrice = ohlcv[exitIndex][1]; // Open price at exit
        tradeDuration = exitIndex - i;

        const priceChange = (exitPrice - entryPrice) / entryPrice;
        const pnl = positionSize * entryPrice * priceChange;

        totalTrades++;
        totalProfit += pnl;

        if (pnl > 0) {
          winningTrades++;
        } else {
          losingTrades++;
        }

        // Update balance
        balance += pnl;

        // Track drawdown
        if (balance > peakBalance) {
          peakBalance = balance;
        }
        const currentDrawdown = ((peakBalance - balance) / peakBalance) * 100;
        if (currentDrawdown > maxDrawdown) {
          maxDrawdown = currentDrawdown;
        }

        i = exitIndex; // Skip to exit point
      } else if (analysis.signal === 'sell') {
        // Short trade
        const exitIndex = Math.min(i + 20, cycleCount - 1);
        exitPrice = ohlcv[exitIndex][1];
        tradeDuration = exitIndex - i;

        const priceChange = (entryPrice - exitPrice) / entryPrice; // Short: profit when price drops
        const pnl = positionSize * entryPrice * priceChange;

        totalTrades++;
        totalProfit += pnl;

        if (pnl > 0) {
          winningTrades++;
        } else {
          losingTrades++;
        }

        // Update balance
        balance += pnl;

        // Track drawdown
        if (balance > peakBalance) {
          peakBalance = balance;
        }
        const currentDrawdown = ((peakBalance - balance) / peakBalance) * 100;
        if (currentDrawdown > maxDrawdown) {
          maxDrawdown = currentDrawdown;
        }

        i = exitIndex; // Skip to exit point
      }
    }

    const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;
    const averageProfit = totalTrades > 0 ? totalProfit / totalTrades : 0;

    console.log(`✅ Backtest complete:`);
    console.log(`   Total Trades: ${totalTrades}`);
    console.log(`   Win Rate: ${winRate.toFixed(1)}% (${winningTrades} win / ${losingTrades} lose)`);
    console.log(`   Total Profit: $${totalProfit.toFixed(2)}`);
    console.log(`   Average Profit: $${averageProfit.toFixed(2)}`);
    console.log(`   Max Drawdown: ${maxDrawdown.toFixed(1)}%`);
    console.log(`   Final Balance: $${balance.toFixed(2)}`);

    return {
      totalTrades,
      winningTrades,
      losingTrades,
      winRate,
      totalProfit,
      averageProfit,
      maxDrawdown,
      finalBalance: balance,
    };
  }

  // Dashboard preview method
  async getDashboardData() {
    const ticker = await this.exchange.fetchTicker();
    const positions = this.exchange.loadPositions();
    const analysis = await this.exchange.analyzeMarket(true);

    return {
      market: this.config.market,
      tradeDirection: this.config.tradeDirection,
      tradeType: this.config.tradeType,
      leverage: this.config.leverage,
      riskPerTrade: this.config.riskPerTrade,
      currentPrice: ticker.last,
      priceChange24h: ticker.percentage,
      signal: analysis.signal,
      confidence: analysis.confidence,
      openPositions: positions.length,
      botStatus: this.isRunning ? 'Running' : 'Stopped',
      uptime: this.isRunning ? Math.floor((Date.now() - (this.intervalId?.ref ? Date.now() - 5 * 60 * 1000 : Date.now())) / 60000) : 0,
    };
  }
}