"use client";

import { Picker } from "@/components/ui/Picker";
import { Button, Segmented } from "@/components/ui/Primitives";
import { useMarketSwitch, type MarketChoice } from "@/hooks/useMarketSwitch";
/** Market, instrument and venue controls that used to live in the header. */
export default function MarketSwitch({ pickerWidth = 248 }: { pickerWidth?: number }) {
  const model = useMarketSwitch();

  return (
    <fieldset
      className="market-switch"
      disabled={model.replaying}
      title={model.replaying ? "Exit the replay to change the market" : undefined}
    >
      <Segmented<MarketChoice>
        value={model.market}
        onChange={model.chooseMarket}
        options={[
          { value: "perpetual", label: "Perp", title: model.perpBlocked ?? "Crypto perpetual futures", disabled: !!model.perpBlocked },
          { value: "spot", label: "Spot", title: model.spotBlocked ?? "Crypto spot", disabled: !!model.spotBlocked },
          { value: "forex", label: "FX", title: "Foreign exchange" },
          { value: "us-perp", label: "US Perp", title: "US stock and ETF perpetuals, traded around the clock" },
        ]}
        ariaLabel="Market"
      />
      <Picker
        searchable
        className="instrument-picker"
        value={model.symbol}
        options={model.instrumentOptions}
        onChange={model.chooseSymbol}
        ariaLabel="Instrument"
        width={pickerWidth}
      />
      {!model.isForex && (
        <Picker
          value={model.venue}
          options={model.venuePickerOptions}
          onChange={model.chooseVenue}
          ariaLabel="Venue"
          width={pickerWidth}
          footer={
            <Button
              className={`chip ${model.isDefaultExchange ? "is-active" : ""}`}
              disabled={model.isDefaultExchange}
              title={model.isDefaultExchange ? "This exchange opens by default" : "Open this exchange by default next time"}
              onClick={() => model.setDefaultExchange({ venue: model.venue, marketType: model.marketType })}
            >
              {model.isDefaultExchange ? "Default exchange" : "Set as default exchange"}
            </Button>
          }
        />
      )}
    </fieldset>
  );
}
