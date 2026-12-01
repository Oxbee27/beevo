export async function runAutomationCycle({
  processDueRestockCampaigns,
  processDueFollowUpMessages,
  processDueBusinessGmailSyncs,
  restockBatchSize,
  batchSize,
  onRestockSuccess = () => {},
  onRestockError = () => {},
  onMessageSuccess = () => {},
  onMessageError = () => {},
  onGmailSyncSuccess = () => {},
  onGmailSyncError = () => {},
}) {
  const result = {
    restock: null,
    messages: null,
    gmailSync: null,
    errors: [],
    exitCode: 0,
  };

  try {
    result.restock = await processDueRestockCampaigns({
      batchSize: restockBatchSize,
    });
    onRestockSuccess(result.restock);
  } catch (error) {
    result.errors.push({ task: "restock", error });
    result.exitCode = 1;
    onRestockError(error);
  }

  try {
    result.messages = await processDueFollowUpMessages({ batchSize });
    onMessageSuccess(result.messages);
  } catch (error) {
    result.errors.push({ task: "messages", error });
    result.exitCode = 1;
    onMessageError(error);
  }

  if (processDueBusinessGmailSyncs) {
    try {
      result.gmailSync = await processDueBusinessGmailSyncs({ batchSize });
      onGmailSyncSuccess(result.gmailSync);
    } catch (error) {
      result.errors.push({ task: "gmail_sync", error });
      result.exitCode = 1;
      onGmailSyncError(error);
    }
  }

  return result;
}
