/** A field's name as it is read: "payg" is PAYG, "made_from" is made from. The note keeps it as it is written. */
export const keyWords = (key: string): string => key.replace(/_+/g, ' ').replace(/\b(abn|acn|api|bas|cpu|dns|fbt|gst|ias|id|ip|os|payg|pdf|qr|ram|tpar|url|usb|vin|vpn)\b/gi, (m) => m.toLocaleUpperCase('en-AU'));
