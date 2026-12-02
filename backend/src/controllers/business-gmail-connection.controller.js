import {
  createBusinessGmailAuthorization,
  completeBusinessGmailAuthorization,
  getBusinessGmailConnection,
  disconnectBusinessGmail,
} from "../services/business-gmail-connection.service.js";

function getSettingsUrl() {
  const frontendUrl = process.env.FRONTEND_URL?.trim();

  if (!frontendUrl) {
    throw new Error("FRONTEND_URL is not configured.");
  }

  return new URL("/app/communication/settings", frontendUrl);
}

export async function createBusinessGmailAuthorizationController(req, res) {
  try {
    const data = await createBusinessGmailAuthorization(
      req.user.businessId,
      req.user.id,
    );

    return res.status(201).json({
      success: true,
      message: "Gmail authorization session created.",
      data,
    });
  } catch (error) {
    if (error.message === "Business owner account could not be verified.") {
      return res.status(403).json({
        success: false,
        message: "Only the verified business owner can connect Gmail.",
      });
    }

    console.error("Gmail authorization creation failed.");

    return res.status(500).json({
      success: false,
      message: "Unable to start Gmail connection. Check the Google OAuth configuration.",
    });
  }
}

export async function getBusinessGmailConnectionController(req, res) {
  try {
    const data = await getBusinessGmailConnection(req.user.businessId);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Gmail connection status lookup failed.");

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve Gmail connection status.",
    });
  }
}

export async function disconnectBusinessGmailController(req, res) {
  try {
    const data = await disconnectBusinessGmail(req.user.businessId);

    return res.status(200).json({
      success: true,
      message: data.disconnected
        ? "Gmail has been disconnected."
        : "No Gmail connection was found.",
      data,
    });
  } catch (error) {
    console.error("Gmail disconnection failed.");

    return res.status(500).json({
      success: false,
      message: "Unable to disconnect Gmail. Please try again.",
    });
  }
}

export async function businessGmailOAuthCallbackController(req, res) {
  let settingsUrl;

  try {
    settingsUrl = getSettingsUrl();

    if (req.query.error) {
      settingsUrl.searchParams.set("gmail", "error");
      settingsUrl.searchParams.set("reason", "authorization_denied");
      return res.redirect(302, settingsUrl.toString());
    }

    const data = await completeBusinessGmailAuthorization({
      code: req.query.code,
      state: req.query.state,
    });

    settingsUrl.searchParams.set("gmail", "connected");
    settingsUrl.searchParams.set("email", data.email);

    return res.redirect(302, settingsUrl.toString());
  } catch (error) {
    console.error("Gmail OAuth callback failed.", {
      name: error?.name || "Error",
      message: error?.message || "Unknown callback error",
      code: error?.code || null,
      status: error?.status || error?.response?.status || null,
      googleError: error?.response?.data?.error || null,
      googleErrorDescription: error?.response?.data?.error_description || null,
    });

    if (!settingsUrl) {
      return res.status(500).send("Gmail connection could not be completed.");
    }

    settingsUrl.searchParams.set("gmail", "error");
    settingsUrl.searchParams.set("reason", "connection_failed");

    return res.redirect(302, settingsUrl.toString());
  }
}
